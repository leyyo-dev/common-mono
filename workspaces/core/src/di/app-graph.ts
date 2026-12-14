import { catalog } from '../catalog/catalog.ts';
import { registry, type AnyClass } from '../registry/registry.ts';
import { container as globalContainer, keyLabel, type Container } from './container.ts';
import type { InjectionKey } from './token.ts';

/**
 * A node of the application's graph. `kind` is `provider` (a key of the container), `unit`, `entry`
 * (an entry of a unit whose class is not loaded), `middleware` or what a contributor adds (`route`
 * of `@leyyo/server`).
 */
export interface AppGraphNode {
  /** Unique in the graph: `<kind>:<label>`, with a number after it when two labels meet. */
  readonly id: string;
  readonly kind: string;
  /** The FQN of a class or a decorator, the name of a token, the path of a route. */
  readonly label: string;
}

/**
 * An edge of the application's graph, from the node that needs to the node it needs: `injects`
 * (a key reads another), `contains` (a unit lists an entry), `uses` (a class or one of its methods
 * carries a middleware) or what a contributor adds (`serves`: a route served by a controller).
 */
export interface AppGraphEdge {
  readonly from: string;
  readonly to: string;
  readonly kind: string;
  /** The method an edge of a member is about (`uses` of a route's middleware). */
  readonly member?: string;
}

/** The graph of an application: plain data, so `JSON.stringify` writes it as it is. */
export interface AppGraphData {
  readonly nodes: readonly AppGraphNode[];
  readonly edges: readonly AppGraphEdge[];
}

/** What a contributor of the graph adds to: its nodes, its edges, and the node of a key. */
export interface AppGraphBuilder {
  /** Adds a node of `kind` and `label` once; gives its id (the same one again for a second call). */
  node(kind: string, label: string): string;
  /** Adds an edge once. */
  edge(edge: AppGraphEdge): void;
  /** The id of the node of a key of the container, adding it when it is not there. */
  keyNode(key: InjectionKey): string;
}

/** A part of the graph that only another package knows (the routes of the HTTP server). */
export type AppGraphContributor = (builder: AppGraphBuilder, container: Container) => void;

/**
 * The dependency graph of an application (common-151), from the container, the catalog and the
 * registry: its providers and what each injects, its units and their entries, the middleware on
 * its classes, and what the packages contribute (the routes of `@leyyo/server`). As JSON for
 * tools, as Mermaid for people, like nestjs-spelunker and Nest Devtools.
 */
export interface AppGraph {
  /**
   * Builds the graph of `container` (the application's by default). Read once the application
   * started: injections are known when their instances were created.
   */
  of(container?: Container): AppGraphData;
  /** The graph as a Mermaid `flowchart LR`, one shape per kind of node, the edges labelled. */
  toMermaid(graph: AppGraphData): string;
  /**
   * Adds a contributor; every later `of` runs it after the core's own parts.
   * @returns A function that removes it.
   */
  contribute(contributor: AppGraphContributor): () => void;
}

/** The Mermaid shape of each kind of node: open and close; others are boxes. */
const SHAPES: Readonly<Record<string, readonly [string, string]>> = {
  provider: ['[', ']'],
  unit: ['[[', ']]'],
  entry: ['[/', '/]'],
  middleware: ['{{', '}}'],
  route: ['([', '])'],
};

class AppGraphBuilderImpl implements AppGraphBuilder {
  readonly nodes: AppGraphNode[] = [];
  readonly edges: AppGraphEdge[] = [];
  private readonly _ids = new Map<string, string>();
  private readonly _keys = new Map<InjectionKey, string>();
  private readonly _edgeIds = new Set<string>();
  private readonly _taken = new Set<string>();

  node(kind: string, label: string): string {
    const name = `${kind}\u0000${label}`;
    const known = this._ids.get(name);
    if (known !== undefined) {
      return known;
    }
    const id = this._free(`${kind}:${label}`);
    this._ids.set(name, id);
    this.nodes.push({ id, kind, label });
    return id;
  }

  edge(edge: AppGraphEdge): void {
    const id = [edge.from, edge.to, edge.kind, edge.member ?? ''].join('\u0000');
    if (!this._edgeIds.has(id)) {
      this._edgeIds.add(id);
      this.edges.push(edge);
    }
  }

  keyNode(key: InjectionKey): string {
    const known = this._keys.get(key);
    if (known !== undefined) {
      return known;
    }
    // Two keys with one label (two classes of one name without FQN) are two nodes.
    const id = this._free(`provider:${keyLabel(key)}`);
    this._keys.set(key, id);
    this.nodes.push({ id, kind: 'provider', label: keyLabel(key) });
    return id;
  }

  /** `id`, or `id#2`, `id#3`... when it is taken. */
  private _free(id: string): string {
    let free = id;
    for (let n = 2; this._taken.has(free); n++) {
      free = `${id}#${String(n)}`;
    }
    this._taken.add(free);
    return free;
  }
}

class AppGraphImpl implements AppGraph {
  private readonly _contributors = new Set<AppGraphContributor>();

  of(container: Container = globalContainer): AppGraphData {
    const builder = new AppGraphBuilderImpl();
    const keys = container.$leyyo.keys();
    for (const key of keys) {
      const from = builder.keyNode(key);
      for (const dep of container.$leyyo.dependenciesOf(key)) {
        builder.edge({ from, to: builder.keyNode(dep), kind: 'injects' });
      }
      if (typeof key === 'function') {
        this._middleware(builder, key, from);
      }
    }
    this._units(builder, keys);
    for (const contributor of [...this._contributors]) {
      contributor(builder, container);
    }
    return { nodes: builder.nodes, edges: builder.edges };
  }

  toMermaid(graph: AppGraphData): string {
    const index = new Map(graph.nodes.map((node, i) => [node.id, `n${String(i)}`]));
    const lines = ['flowchart LR'];
    for (const node of graph.nodes) {
      const [open, close] = SHAPES[node.kind] ?? ['[', ']'];
      lines.push(`  ${index.get(node.id) ?? ''}${open}"${this._text(node.label)}"${close}`);
    }
    for (const edge of graph.edges) {
      const label = edge.member === undefined ? edge.kind : `${edge.kind} ${edge.member}`;
      lines.push(
        `  ${index.get(edge.from) ?? ''} -->|${this._text(label)}| ${index.get(edge.to) ?? ''}`,
      );
    }
    return `${lines.join('\n')}\n`;
  }

  contribute(contributor: AppGraphContributor): () => void {
    this._contributors.add(contributor);
    return () => {
      this._contributors.delete(contributor);
    };
  }

  /** The middleware on a class and its methods: an edge `uses` per decorator, with its member. */
  private _middleware(builder: AppGraphBuilderImpl, cls: AnyClass, from: string): void {
    for (const entry of registry.decoratorsOf(cls)) {
      if (entry.def.category === 'middleware') {
        builder.edge({
          from,
          to: builder.node('middleware', entry.def.fqn),
          kind: 'uses',
          ...(entry.member === undefined ? {} : { member: entry.member }),
        });
      }
    }
  }

  /** The units and their entries: a loaded entry is the node of its class, else an `entry`. */
  private _units(builder: AppGraphBuilderImpl, keys: readonly InjectionKey[]): void {
    const byLabel = new Map<string, InjectionKey>();
    for (const key of keys) {
      byLabel.set(keyLabel(key), key);
    }
    for (const unit of catalog.units) {
      const from = builder.node('unit', unit.fqn);
      for (const fqn of unit.entries) {
        const key = byLabel.get(fqn);
        const to = key === undefined ? builder.node('entry', fqn) : builder.keyNode(key);
        builder.edge({ from, to, kind: 'contains' });
      }
    }
  }

  /** A label inside the quotes of Mermaid: its quotes as the entity Mermaid reads. */
  private _text(label: string): string {
    return label.replace(/"/g, '#quot;');
  }
}

/** The dependency graph of an application, as JSON and Mermaid (common-151). */
export const appGraph: AppGraph = new AppGraphImpl();
