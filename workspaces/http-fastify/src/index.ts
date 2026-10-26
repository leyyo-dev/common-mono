// @leyyo/http/server first: it loads @leyyo/node, @leyyo/core and the http-server area.
import '@leyyo/http/server';

export { FastifyProvider, FastifySetup, type FastifySetupOptions } from './fastify.ts';
// Fastify is installed by this package only; applications import it from here (one copy).
export {
  default as fastify,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
