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
- TypeORM'un resmî bir TC39 desteği bulunamadı; kesin bilgi için changelog'una bakmak lazım.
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

Leyyo'nun DTO'larında zaten tip bilgisi var (`@Field('text')`). Leyyo'nun TC39 decorator'larıyla
yazılmış bir sınıftan `EntitySchema` otomatik üretilebilir:

```ts
@Table('users')
class User {
  @PrimaryKey() @Field('integer') id!: number;
  @Field('text') @MaxLength(100) name!: string;
  @Field('text | undefined') email?: string;
}

// The adapter builds the EntitySchema from these decorators.
```

Kullanıcı tek bir sınıf yazar, TypeORM arkada üretilen şemayı kullanır. Aynı fikir Mongoose'un
`Schema`'sı için de geçerli; iki adaptör aynı tip bilgisini paylaşabilir. (`@Table` ve
`@PrimaryKey` burada sadece fikri göstermek için; isimler henüz karar değil.)

## Önerilen yaklaşım

1. **Prisma ile başla: `@leyyo/sql-prisma`.** Leyyo'nun veri kaynağı kalıbına (`dsr`) uyuyor:
   - `PrismaClient` re-export edilir;
   - bağlantı `.configure()`, `.native()` ve `.attach()` ile kurulur;
   - lifecycle'da açılıp kapanır;
   - `ping` için `SELECT 1` çalışır;
   - metrikler Prisma'nın `$extends` sorgu kancasıyla toplanır.
2. **Mongoose decorator'suz: `@leyyo/document-mongoose`.** `@Field` bilgisinden Mongoose
   `Schema`'sı üretilir; Typegoose'a gerek kalmaz, aynı sınıf hem DTO hem model olur.
3. **TypeORM'da legacy decorator'ları içeri alma.** Ya kullanıcıya `EntitySchema` ile yazdır ya da
   Leyyo'nun TC39 decorator'larından `EntitySchema` üret. Legacy decorator'lar tüm projeyi legacy
   moda geri çeker.
4. **Konum:** sql-knex örneğine uyarak `@leyyo/sql-prisma` ve `@leyyo/sql-typeorm` sql-mono'ya,
   `@leyyo/document-mongoose` document-mono'ya.

## Neden değerli?

- **`leyyo migrate nest` codemod'unun en büyük eksiğini kapatıyor.** Veri katmanı codemod'da kapsam
  dışıydı (cli-mono `docs/todo.md`). Adaptörler olunca bir NestJS projesi veri katmanına dokunmadan
  Leyyo'ya geçebilir: önce framework değişir, veri katmanı sonra ve isteğe bağlı olarak
  entity-mono'ya taşınır.
- **Geçiş korkusunu azaltır.** "Prisma'nı bırakmak zorunda değilsin" benimsemede önemli bir mesaj.

Dikkat: bunlar ince adaptörler olarak kalmalı; Leyyo'nun kendi veri katmanıyla (sql-mono,
document-mono, entity-mono) yarışan ikinci bir ORM katmanına dönüşmemeli.

## Mongoose ve entity-mono

Mongoose yalnızca MongoDB'de çalışır; bir Mongoose modeli PostgreSQL `jsonb` veya Couchbase
üzerinde çalışmaz (Couchbase'in Mongoose benzeri ODM'i ayrı bir kütüphane, Ottoman). Veritabanından
bağımsızlık entity-mono'nun işi: aynı entity tanımı `@leyyo/entity-document` ile Couchbase,
MongoDB, Firestore, DynamoDB ve Cosmos DB'de, `@leyyo/entity-sql` ile PostgreSQL, MySQL, MSSQL ve
Oracle'da (JSON kolonlarında) çalışıyor.

Bu yüzden `@leyyo/document-mongoose` bir geçiş aracı: Mongoose kullanan bir NestJS projesi veri
katmanına dokunmadan Leyyo'ya geçer. Veritabanı değiştirmek isteyen entity-mono'ya taşınır.
Şemalar `@Field`'dan üretildiği için aynı sınıf daha sonra entity-mono'ya taşınabilir.

## Öneri: `@Field`'ın taşımadığı bilgiler

Henüz karar değil (2026-11-08).

- **entity-mono'nun decorator'ları kullanılmaz.** Anlamları farklı: entity-mono'da `@Relation`
  hedefin bir parçasını (portion) kayda gömer, join yoktur; TypeORM'da ilişki bir foreign key ve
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

| Bilgi | Mongoose | TypeORM |
| --- | --- | --- |
| Koleksiyon / tablo | `@MongooseModel('users', { timestamps })` | `@TypeormEntity('users', { schema })` |
| Birincil anahtar | gerekmez (`_id`, `ObjectId`) | `@PrimaryKey({ generated: 'increment' \| 'uuid' })` |
| Index | `@Index({ unique, sparse, expiresMs })`; birleşik index sınıfta | aynı isim, kendi paketinde |
| İlişki | `@Ref(() => User)`: `ObjectId` ve `populate` için `ref` | `@ManyToOne`, `@OneToMany`, `@ManyToMany`, `@JoinColumn` |
| Kütüphaneye özgü ayar (kaçış yolu) | `@Prop({ ...SchemaTypeOptions })` | `@Column({ type: 'varchar', precision, name })` |

## Öneri: genişletme (hook'lar, sanal alanlar)

Mongoose'da hepsi var: middleware (`pre` / `post`: `save`, `validate`, `find`, `updateOne`,
`deleteOne`, `aggregate`...), virtual'lar (hesaplanan alanlar, virtual populate), instance
method'ları, static'ler, query helper'lar ve plugin'ler. Henüz karar değil (2026-11-08).

- **Sınıfın kendisi:** Mongoose'un `schema.loadClass(Class)`'ı getter'ları virtual'a, method'ları
  instance method'una, static method'ları static'e çevirir. Kullanıcı zaten tek sınıf yazdığı için
  adaptör bunu çağırır; yeni API gerekmez.
- **Hook'lar ve plugin'ler:** setup'ta Mongoose'un kendi API'siyle, üretilen şemayı alan bir
  callback: `.schema(User, (s) => { s.pre('save', ...); s.plugin(...); })`. Leyyo kendi hook
  dilini yazmaz.
- **Elle yazılmış `Schema` da kabul edilir:** decorator'suz düz `Schema` kullanan projeler onu
  olduğu gibi verir. `@nestjs/mongoose`'un legacy `@Prop`'larıyla yazılmış projeler
  `leyyo migrate nest` ile `@Field` ve yukarıdaki decorator'lara çevrilir.
- **TypeORM:** `EntitySchema`'da decorator'lı entity listener'ları (`@BeforeInsert`) yok; karşılığı
  `EntitySubscriberInterface` (subscriber'lar), setup'ta verilir. Üretilen `EntitySchema` de aynı
  callback'le değiştirilebilir.

## Kararlar

- **Sıra (2026-11-08):**
  1. Prisma (`@leyyo/sql-prisma`)
  2. Mongoose (`@leyyo/document-mongoose`)
  3. TypeORM (`@leyyo/sql-typeorm`): yalnızca `EntitySchema` ile; legacy decorator'lar
     (`@Entity`, `@Column`) ve `reflect-metadata` adaptöre girmiyor.
  4. MikroORM: adaptör olarak eklenecek, son sırada.
- **Şemalar `@Field`'dan üretilir (2026-11-08):** Mongoose `Schema`'sı ve TypeORM `EntitySchema`'sı
  Leyyo'nun TC39 decorator'larıyla yazılmış sınıftan adaptör tarafından üretilir; kullanıcı tek bir
  sınıf yazar. İki adaptör aynı tip bilgisini paylaşır.

## Açık sorular

- `@Field`'ın taşımadığı bilgiler için yukarıdaki öneri kabul ediliyor mu?
- Genişletme için yukarıdaki öneri (`loadClass`, `.schema(...)` callback'i, elle yazılmış şema)
  kabul ediliyor mu?
- MikroORM adaptörünün yeri: hem SQL hem MongoDB sürücüsü olduğu için sql-mono mu, document-mono mu,
  yoksa ayrı bir repo mu? Hangi decorator'larını kullanacak (standart decorator'lar mı,
  `EntitySchema` karşılığı mı)?
- Zamanlama: refactor'dan sonra mı?
- TypeORM'un güncel sürümünde TC39 desteği var mı? Adaptör `EntitySchema` kullanacağı için artık
  engel değil; yalnızca bilgi amaçlı.
