# TypeORM, Mongoose ve Prisma adaptörleri

Leyyo'da TypeORM, Mongoose ve Prisma'nın kullanılması üzerine bir konuşmanın özeti (2026-11-08).
Alınan kararlar "Kararlar" bölümünde; açık sorular sonda.

## Soru

> TypeORM, Mongoose ve Prisma'nın NestJS'siz kütüphaneleri var mı? Onları alıp yeni DI ve
> decorator ortamına aktarsam?

## Kütüphanelerin kendisi zaten NestJS'siz

TypeORM, Mongoose ve Prisma framework'ten bağımsız kütüphaneler. NestJS'teki `@nestjs/typeorm`,
`@nestjs/mongoose` ve `nestjs-prisma` sadece ince adaptörler: bir modül tanımlıyor (`forRoot`),
bağlantıyı açıp kapatıyor ve DI'a veriyor (`@InjectRepository`, `@InjectModel`).

Yani kütüphaneleri taşımaya gerek yok; Leyyo için aynı ince adaptörleri yazmak yeterli. Bunun
örneği zaten var: `@leyyo/sql-knex` knex'i kurup re-export ediyor, bir host'la lifecycle'a
bağlıyor ve `@InjectKnex` ile DI'a veriyor.

## Asıl sorun: decorator'lar

Leyyo standart TC39 decorator'larını kullanıyor. Bir TypeScript projesi ya legacy decorator'larla
(`experimentalDecorators`) ya da TC39 decorator'larıyla derlenir; aynı derlemede ikisi birden
çalışmaz.

| Kütüphane | Decorator kullanımı                                                                                                 | Leyyo'ya uyum                         |
| --------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Prisma    | Yok: `schema.prisma` ve üretilen bir client                                                                         | En kolayı, hiçbir engel yok           |
| Mongoose  | Kendisinde yok, `Schema` nesneleri. Decorator'lar `@nestjs/mongoose` ve Typegoose'dan geliyor; ikisi de legacy      | Decorator'suz kullanıldığında kolay   |
| TypeORM   | `@Entity`, `@Column` legacy decorator'lar ve `reflect-metadata`; kolon tipleri `emitDecoratorMetadata`'dan okunuyor | Zor; decorator'suz yol `EntitySchema` |

- Bir Mongoose maintainer'ı decorator desteğini standart spec'e tam girene kadar beklettiklerini
  söylemiş ([GitHub tartışması](https://www.github.com/Automattic/mongoose/discussions/13872)).
- Typegoose hâlâ legacy decorator ve `emitDecoratorMetadata` istiyor
  ([oneuptime](https://oneuptime.com/blog/post/2026-03-31-mongodb-typegoose-for-typescript-first-mongodb-models/view)).
- TypeORM 1.1.2'nin decorator'ları hâlâ legacy imzalı (`function (object, propertyName)`);
  `context.metadata` veya `addInitializer` kullanılmıyor. TC39 desteği yok (paketin kaynağından,
  2026-11-08).
- MikroORM 7 decorator'ları ayrı bir paket olarak sunuyor ve standart (ES spec) decorator'ları da
  destekliyor ([MikroORM dokümanı](https://mikro-orm.io/docs/using-decorators),
  [@mikro-orm/decorators](https://jsr.io/@mikro-orm/decorators)). Decorator'lı bir ORM isteyen
  için Leyyo'ya en uygun aday olabilir.

## `EntitySchema` nedir?

Ayrı bir ORM değil; TypeORM'un kendi sınıfı. Bir entity'yi decorator kullanmadan, düz bir nesneyle
tanımlamanın yolu. Aynı ORM, aynı repository'ler, aynı sorgular.

Decorator ile (legacy decorator ve `reflect-metadata` gerekiyor):

```ts
@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ length: 100 })
  name!: string;

  @Column({ nullable: true })
  email?: string;

  @OneToMany(() => Order, (order) => order.user)
  orders!: Order[];
}
```

`EntitySchema` ile (decorator yok):

```ts
export interface User {
  id: number;
  name: string;
  email?: string;
  orders: Order[];
}

export const UserSchema = new EntitySchema<User>({
  name: 'User',
  tableName: 'users',
  columns: {
    id: { type: Number, primary: true, generated: true },
    name: { type: String, length: 100 },
    email: { type: String, nullable: true },
  },
  relations: {
    orders: { type: 'one-to-many', target: 'Order', inverseSide: 'user' },
  },
});
```

Kullanımı aynı:

```ts
const dataSource = new DataSource({ type: 'postgres', entities: [UserSchema, OrderSchema] });
const users = dataSource.getRepository(UserSchema);
await users.findOneBy({ id: 7 });
```

- Avantajı: decorator'a ve `reflect-metadata`'ya ihtiyaç yok, TC39 kullanan bir projede sorunsuz
  çalışır.
- Dezavantajı: bilgi iki yerde yazılıyor (interface ve şema); daha uzun ve hataya açık.

### Leyyo'daki fırsat

Leyyo'nun DTO'larında zaten tip bilgisi var (`@Field('leyyo.core.PlainText')`). Leyyo'nun TC39 decorator'larıyla
yazılmış bir sınıftan `EntitySchema` otomatik üretilebilir:

```ts
@Table('users')
class User {
  @PrimaryKey()
  @Field('leyyo.core.Integer')
  id!: number;
  @Field('leyyo.core.PlainText')
  @MaxLength(100)
  name!: string;
  @Field('leyyo.core.PlainText | undefined')
  email?: string;
}

// The adapter builds the EntitySchema from these decorators.
```

Kullanıcı tek bir sınıf yazar, TypeORM arkada üretilen şemayı kullanır. Aynı fikir Mongoose'un
`Schema`'sı için de geçerli; iki adaptör aynı tip bilgisini paylaşabilir. (`@Table` ve
`@PrimaryKey` burada sadece fikri göstermek için; kararlaştırılan adlar aşağıdaki tabloda.)

## Önerilen yaklaşım

1. **Prisma ile başla: `@leyyo/orm-prisma`.** Leyyo'nun veri kaynağı kalıbına (`dsr`) uyuyor:
   - `PrismaClient` re-export edilir;
   - bağlantı `.configure()`, `.native()` ve `.attach()` ile kurulur;
   - lifecycle'da açılıp kapanır;
   - `ping` için `SELECT 1` çalışır;
   - metrikler Prisma'nın `$extends` sorgu kancasıyla toplanır.
2. **Mongoose decorator'suz: `@leyyo/orm-mongoose`.** `@Field` bilgisinden Mongoose
   `Schema`'sı üretilir; Typegoose'a gerek kalmaz, aynı sınıf hem DTO hem model olur.
3. **TypeORM'da legacy decorator'ları içeri alma.** Ya kullanıcıya `EntitySchema` ile yazdır ya da
   Leyyo'nun TC39 decorator'larından `EntitySchema` üret. Legacy decorator'lar tüm projeyi legacy
   moda geri çeker.
4. **Konum:** ~~sql-mono ve document-mono~~; yerine `leyyo/orm-mono` (aşağıda, 2026-11-08).

## Neden değerli?

- **`leyyo convert nest` codemod'unun en büyük eksiğini kapatıyor.** Veri katmanı codemod'da kapsam
  dışıydı (`cli-*` maddeleri, `docs/todo.md`). Adaptörler olunca bir NestJS projesi veri katmanına dokunmadan
  Leyyo'ya geçebilir: önce framework değişir, veri katmanı sonra ve isteğe bağlı olarak
  entity-mono'ya taşınır.
- **Geçiş korkusunu azaltır.** "Prisma'nı bırakmak zorunda değilsin" benimsemede önemli bir mesaj.

Dikkat: bunlar ince adaptörler olarak kalmalı; Leyyo'nun kendi veri katmanıyla (sql-mono,
document-mono, entity-mono) yarışan ikinci bir ORM katmanına dönüşmemeli.

## Mongoose ve entity-mono

Mongoose yalnızca MongoDB'de çalışır; bir Mongoose modeli PostgreSQL `jsonb` veya Couchbase
üzerinde çalışmaz (Couchbase'in Mongoose benzeri ODM'i ayrı bir kütüphane, Ottoman). Veritabanından
bağımsızlık entity-mono'nun işi: aynı entity tanımı `@leyyo/record-document` ile Couchbase,
MongoDB, Firestore, DynamoDB ve Cosmos DB'de, `@leyyo/record-sql` ile PostgreSQL, MySQL, MSSQL ve
Oracle'da (JSON kolonlarında) çalışıyor.

Bu yüzden `@leyyo/orm-mongoose` bir geçiş aracı: Mongoose kullanan bir NestJS projesi veri
katmanına dokunmadan Leyyo'ya geçer. Veritabanı değiştirmek isteyen entity-mono'ya taşınır.
Şemalar `@Field`'dan üretildiği için aynı sınıf daha sonra entity-mono'ya taşınabilir.

## `@Field`'ın taşımadığı bilgiler

Kabul edildi (2026-11-08).

- **entity-mono'nun decorator'ları kullanılmaz.** Anlamları farklı: entity-mono'da `@Relation`
  hedefin bir parçasını (ref) kayda gömer, join yoktur; TypeORM'da ilişki bir foreign key ve
  join'dir. `@Entity` de FQN, isolation ve soft delete getirir; adaptör bunları sağlamaz. Ayrıca
  sql-mono ve document-mono entity-mono'nun altında; ona bağımlı olamazlar.
- **`@Field` ve validator'lardan okunanlar:** tip, isteğe bağlılık (`| undefined`, `| null`),
  `@MaxLength` (kolon uzunluğu), `@Min` / `@Max`, literal ve enum değerleri, iç içe DTO (Mongoose
  alt dokümanı, TypeORM embedded veya `jsonb`), `List<...>` (dizi). Okuma, `@leyyo/core`'un DTO
  metadata'sından yapılır (doc-mono'nun JSON Schema üretimi gibi).
- **Yalnızca depolamaya özgü bilgiler için yeni decorator'lar, her adaptörün kendi paketinde.**
  Kavramlar farklı (koleksiyon ve `ObjectId` / tablo, üretilen anahtar, foreign key). İsimler
  teknolojinin adını taşır; TypeORM'un ve entity-mono'nun `@Entity`'siyle karışmaz, geçişte aynı
  dosyada iki `@Entity` olmaz. Hepsi `registry.define(...)` ile tanımlanır.

| Bilgi                              | Mongoose                                                        | TypeORM                                                  |
| ---------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------- |
| Koleksiyon / tablo                 | `@MongooseModel('users', { timestamps })`                       | `@TypeormEntity('users', { schema })`                    |
| Birincil anahtar                   | gerekmez (`_id`, `ObjectId`)                                    | `@PrimaryKey({ generated: 'increment' \| 'uuid' })`      |
| Index                              | `@Index({ unique, sparse, expiresMs })`; birleşik index sınıfta | aynı isim, kendi paketinde                               |
| İlişki                             | `@Ref(() => User)`: `ObjectId` ve `populate` için `ref`         | `@ManyToOne`, `@OneToMany`, `@ManyToMany`, `@JoinColumn` |
| Kütüphaneye özgü ayar (kaçış yolu) | `@Prop({ ...SchemaTypeOptions })`                               | `@Column({ type: 'varchar', precision, name })`          |

## Genişletme (hook'lar, sanal alanlar)

Mongoose'da hepsi var: middleware (`pre` / `post`: `save`, `validate`, `find`, `updateOne`,
`deleteOne`, `aggregate`...), virtual'lar (hesaplanan alanlar, virtual populate), instance
method'ları, static'ler, query helper'lar ve plugin'ler. Kabul edildi (2026-11-08).

- **Sınıfın kendisi:** Mongoose'un `schema.loadClass(Class)`'ı getter'ları virtual'a, method'ları
  instance method'una, static method'ları static'e çevirir. Kullanıcı zaten tek sınıf yazdığı için
  adaptör bunu çağırır; yeni API gerekmez.
- **Hook'lar ve plugin'ler:** setup'ta Mongoose'un kendi API'siyle, üretilen şemayı alan bir
  callback: `.schema(User, (s) => { s.pre('save', ...); s.plugin(...); })`. Leyyo kendi hook
  dilini yazmaz.
- **Elle yazılmış `Schema` da kabul edilir:** decorator'suz düz `Schema` kullanan projeler onu
  olduğu gibi verir. `@nestjs/mongoose`'un legacy `@Prop`'larıyla yazılmış projeler
  `leyyo convert nest` ile `@Field` ve yukarıdaki decorator'lara çevrilir.
- **TypeORM:** `EntitySchemaOptions`'da listener seçeneği yok (1.1.2'de doğrulandı); entity
  listener'ları (`@BeforeInsert`) yalnızca decorator'la tanımlanıyor. Karşılığı subscriber'lar
  (`EntitySubscriberInterface`; `listenTo()` bir `EntitySchema` döndürebilir), setup'ta verilir.
  Üretilen `EntitySchema` de aynı callback'le değiştirilebilir.

## MikroORM'un yeri ve bütün adaptörlerin evi

Kabul edildi (2026-11-08).

MikroORM tek bir çekirdek (`@mikro-orm/core`: EntityManager, unit of work, identity map) ve ayrı
sürücü paketleri: PostgreSQL, MySQL, MariaDB, SQLite, libSQL, MSSQL ve MongoDB. Sürücüye göre iki
pakete bölmek (`sql-mikroorm`, `document-mikroorm`) çekirdeği iki pakete kurdurur; kütüphaneyi
yalnızca bir paket kurar kuralına (`prv.3.2`) ve tek kopya kuralına (`one`) ters düşer. MikroORM
tek pakette kalmalı; sürücüleri `sql-knex`'teki gibi isteğe bağlı peer'lar (`dsr.8.4`).

Bu paketin doğal yeri ne sql-mono ne document-mono. Aynı soru ötekiler için de var: Mongoose
(document-mono) ve TypeORM (sql-mono) `@Field`'dan şema üreten ortak kodu paylaşacak, ama ayrı
repolarda bunu ancak üçüncü bir paket üzerinden yapabilirler.

Öneri: dört adaptör tek bir repoda, `leyyo/orm-mono`:

| Paket                            | Ne                                                                  |
| -------------------------------- | ------------------------------------------------------------------- |
| `@leyyo/orm` (`workspaces/base`) | `@Field` ve validator metadata'sını okuyan ortak kod, ortak testler |
| `@leyyo/orm-prisma`              | Prisma                                                              |
| `@leyyo/orm-mongoose`            | Mongoose                                                            |
| `@leyyo/orm-typeorm`             | TypeORM, `EntitySchema` ile                                         |
| `@leyyo/orm-mikroorm`            | MikroORM, bütün sürücüleri                                          |

- Depolamaya özgü decorator'lar yine her adaptörün kendi paketinde (kabul edilen karar).
- MikroORM'un ES (TC39) decorator'ları (`@mikro-orm/decorators`) Leyyo ile derlenir, ama aynı tip
  bilgisini `@Field`'ın yanına ikinci kez yazdırır. Kabul edilen kararla tutarlı olarak şema
  `@Field`'dan üretilir (`defineEntity` / `EntitySchema`); elle yazılmış şema da kabul edilir.
- "Leyyo'nun kendi veri katmanıyla yarışmasın" uyarısı ayrı bir repoyla daha görünür olur:
  orm-mono yalnızca bu dört kütüphanenin adaptörlerini tutar.
- Bu, "Önerilen yaklaşım"ın 4. maddesini (sql-mono ve document-mono) değiştirir ve `mon.11`'e
  orm-mono için yeni bir istisna maddesi gerektirir. Adaptörler `dsr`'deki gibi `.configure()`,
  `.native()`, `.attach()`, isimli havuz ve lifecycle kalıbını izler.
- Bağlantı paylaşımı (`dsr.5.5`): Prisma'nın driver adapter'ı (`@prisma/adapter-pg`) bir `pg`
  Pool'u kabul eder, yani `@leyyo/sql-postgres`'in bağlantısını kullanabilir. Diğerleri için
  ayrıca bakılacak.

## Bağlantı paylaşımı (`dsr.5.5`)

Bir adaptör, aynı parametrelerle bağlanmış bir Leyyo sürücüsünün bağlantısını kullanabilir mi?
Araştırma ve karar 2026-11-08: tablodaki gibi.

| Kütüphane  | Dışarıdan bağlantı                                                                                                                                                               | Paylaşılacak Leyyo bağlantısı                                      | Durum                                                                                                                                                            |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma     | Driver adapter: `new PrismaPg(pool)` bir `pg` Pool alır (`pg.Pool \| pg.PoolConfig \| string`); dışarıdan gelen Pool'u varsayılan olarak kapatmaz (`disposeExternalPool: false`) | `@leyyo/sql-postgres` (diğer veritabanlarının adapter'ları ayrıca) | Mümkün, doğrulandı                                                                                                                                               |
| Mongoose   | `createConnection().setClient(mongoClient)` (v5-v9 API'sinde var)                                                                                                                | `@leyyo/document-mongodb`'nin `MongoClient`'ı                      | Mümkün; Mongoose kendi `mongodb` sürümünü getiriyor, iki sürüm uyumlu olmalı                                                                                     |
| TypeORM    | Resmî yolu yok; `driver` seçeneği bir Pool değil `pg` modülünü alır, açık bir issue var                                                                                          | yok                                                                | Kendi havuzunu açar                                                                                                                                              |
| MikroORM 7 | Kysely üzerinde; `driverOptions` hazır bir `Kysely` örneği, bir dialect veya bunları döndüren bir fonksiyon alır. Kysely'nin `PostgresDialect`'i bir `pg` Pool alır              | `@leyyo/sql-postgres`                                              | Mümkün, doğrulandı; ama `orm.close()` Kysely'yi `destroy` eder, o da Pool'u kapatır (`pool.end()`). Adaptör dialect'e `end()`'i boş bir Pool sarmalayıcısı verir |

- Paylaşılamayan bağlantı (`dsr.5.4` gibi) adaptörün kendi bağlantısıdır; adaptör açar, kapatır,
  sağlık kontrolü ve metrikleri ona aittir.
- Paylaşılan bağlantıda kural `dsr.5.5` ile aynı: bağlantı kök sürücünündür, adaptör onu kapatmaz.

Doğrulama 2026-11-08, paketlerin kaynağından: `@prisma/adapter-pg` 7.10.1, `@mikro-orm/postgresql`
ve `@mikro-orm/sql` 7.2.8 (`AbstractSqlConnection.createKysely`, `close`), `typeorm` 1.1.2.

Kaynaklar: [Mongoose `setClient`](https://mongoosejs.com/docs/api/connection.html),
[TypeORM issue](https://lightrun.com/answers/typeorm-typeorm-use-an-existing-pgclient-connection),
[MikroORM SQL sürücüleri](https://mikro-orm.io/docs/next/usage-with-sql),
[MikroORM `createKysely`](https://jsr.io/@mikro-orm/sql@7.1.7/doc/~/AbstractSqlConnection.prototype.createKysely).

## Kararlar

- **Sıra (2026-11-08):**
  1. Prisma (`@leyyo/orm-prisma`)
  2. Mongoose (`@leyyo/orm-mongoose`)
  3. TypeORM (`@leyyo/orm-typeorm`): yalnızca `EntitySchema` ile; legacy decorator'lar
     (`@Entity`, `@Column`) ve `reflect-metadata` adaptöre girmiyor.
  4. MikroORM: adaptör olarak eklenecek, son sırada.
- **Şemalar `@Field`'dan üretilir (2026-11-08):** Mongoose `Schema`'sı ve TypeORM `EntitySchema`'sı
  Leyyo'nun TC39 decorator'larıyla yazılmış sınıftan adaptör tarafından üretilir; kullanıcı tek bir
  sınıf yazar. İki adaptör aynı tip bilgisini paylaşır.
- **Depolamaya özgü decorator'lar (2026-11-08):** entity-mono'nun decorator'ları kullanılmaz; her
  adaptör kendi paketinde, teknolojinin adını taşıyan decorator'lar sunar (yukarıdaki tablo).
- **Genişletme (2026-11-08):** `loadClass` ile sınıfın getter'ları, method'ları ve static'leri;
  hook'lar ve plugin'ler `.schema(...)` callback'iyle; elle yazılmış `Schema` da kabul edilir;
  TypeORM'da subscriber'lar.
- **Bağlantı paylaşımı (2026-11-08):** Prisma (`pg` Pool), Mongoose (`setClient`, sürüm uyumluysa)
  ve MikroORM (Kysely dialect'i üzerinden) aynı parametreli bir Leyyo bağlantısını `dsr.5.5` gibi
  paylaşır; TypeORM kendi havuzunu açar.
- **Ek adaptörler (2026-11-08):** Drizzle (`@leyyo/orm-drizzle`) ve Sequelize'in decorator'suz
  hâli (`@leyyo/orm-sequelize`, `define()`; `sequelize-typescript` yok) orm-mono'ya; Kysely
  sql-mono'ya, `@leyyo/sql-knex`'in yanına (`dsr.8` sanal katmanı gibi). Objection.js, Typegoose
  ve Ottoman yok.
- **Lookup ve search (2026-11-08):** adaptörler lookup ve search'ü destekler (search, search-mono'nun
  bir motoruna yazma kancalarıyla); ref yok, ref isteyen entity-mono'ya geçer.
- **Zamanlama (2026-11-08):** orm-mono core refactor'undan önce yapılır.
- **Ev: `leyyo/orm-mono` (2026-11-08):** dört adaptör tek repoda: `@leyyo/orm` (ortak `@Field`
  okuyucu ve testler), `@leyyo/orm-prisma`, `@leyyo/orm-mongoose`, `@leyyo/orm-typeorm`,
  `@leyyo/orm-mikroorm` (tek paket, sürücüler isteğe bağlı peer). MikroORM'un şeması da `@Field`'dan
  üretilir. Leyyo kurallarında `mon.11.28` olarak yazıldı.
- **`@leyyo/sql-knex` sql-mono'da kalır (2026-11-08):** knex bir ORM değil, sorgu
  oluşturucu; şema üretmez. sql-mono'nun sürücüleri üzerinde sanal bir katman (`dsr.8`):
  bağlantıyı `{ProviderName}Setup.$leyyo.build()` ile sql sürücüsünden kurar, aynı parametreli
  bağlı bir sürücüyle paylaşır, tip kaydına (`sqlKnexTypes`) newsql-mono kendi tiplerini ekler.

## Açık sorular

Yok (2026-11-08).

## Durum

- **2026-11-08:** `leyyo-dev/orm-mono` (private) kuruldu ve Verdaccio'ya yayınlandı (0.1.4):
  - `@leyyo/orm`: isimli havuz (`createOrmPool`), setup tabanı (`OrmSetup`), bağlantı paylaşımı
    (`ormShare`), `@Field` okuyucu (`ormModel`), metrik tipleri.
  - `@leyyo/orm-prisma`: PostgreSQL, `@leyyo/sql-postgres`'in Pool'unu paylaşır; `$extends` ile
    metrikler (`prisma_operations_total`, `prisma_operation_duration_seconds`).
  - `@leyyo/orm-mongoose`: şema `@Field`'dan; `@MongooseModel`, `@Index`, `@Ref`, `@Prop`,
    `loadClass`, `.schema(...)` kancası; `@leyyo/document-mongodb`'nin client'ını paylaşır.
  - `@leyyo/orm-typeorm`: `EntitySchema` `@Field`'dan; `@TypeormEntity`, `@PrimaryKey`, `@Index`,
    ilişki decorator'ları, `@Column`; ayarlar `@leyyo/sql-postgres`'ten, havuz kendisinin.
  - 0.1.5: lookup ve search (`@InLookup`, `@Search`, `@SearchIndex`, `OrmListing`) Mongoose ve
    TypeORM'da; Prisma'da setup seçenekleriyle gelecek.
  - Testler `ly-postgres` ve `ly-mongo`'ya karşı geçiyor. Kalanlar `docs/todo.md`'nin `orm-*` maddelerinde
    (Mongoose ve TypeORM metrikleri, diğer veritabanları, MikroORM).
- **2026-11-08, 0.1.22:** orm-mono'nun açık maddeleri bitti:
  - Prisma: MySQL (`PrismaMariaDb`), SQL Server (`PrismaMssql`), SQLite (`PrismaBetterSqlite3`);
    PostgreSQL dışındakiler havuzlarını sürücünün ayarlarından kendileri açar.
  - Mongoose: gömülü sınıfların indeksleri.
  - TypeORM: MySQL, SQL Server, Oracle (`@leyyo/sql-oracle`'ın `oracledb`'si), SQLite; kolon tipleri
    veritabanına göre.
  - MikroORM: metrikler (Kysely dialect'i üzerinden), MySQL, SQL Server, SQLite.
  - Drizzle: tablolar `@Field`'dan (`drizzleTables.of`, `@DrizzleTable`), MySQL, SQLite.
  - Sequelize: metrikler (`sequelize_queries_total`), MySQL, SQL Server, Oracle, SQLite.
  - Testler `ly-postgres`, `ly-mysql`, `ly-mssql`, `ly-oracle` ve geçici SQLite dosyalarına karşı
    geçiyor. Kalanlar (MikroORM'da SQL Server metrikleri ve Oracle, Drizzle'da SQL Server ve Oracle)
    `docs/todo.md`'nin `orm-*` maddelerinde; ikisi de kütüphanelerin desteğini bekliyor.
