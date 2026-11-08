# Leyyo ve NestJS

Leyyo'nun NestJS ile karşılaştırması (2026-11-08). Kaynak: `docs/STATUS.md`, `docs/todo.md` ve
leyyo/server-mono'daki bir controller örneği. Bilinmeyen noktalar ayrıca belirtildi.

## Güncelleme 2 (2026-11-09, akşam)

Aynı gün eklenen HTTP middleware'leri ve seçenekleriyle.

### NestJS'in popüler parçaları ve Leyyo'daki karşılıkları

| İhtiyaç                   | NestJS                                              | Leyyo                                                                                                          | Kıyas                                                |
| ------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Rate limiting             | `@nestjs/throttler`                                 | `@leyyo/caller-limit`: `@RateLimit` (IP, kullanıcı, client, oturum), slow-down, Redis ve düşünce belleğe geçiş | Önde: slow-down ve yedek sayaç hazır                 |
| Cookie                    | `cookie-parser` (Express middleware'i)              | `@leyyo/caller-cookie`: imzalı cookie, güvenli varsayılanlar, `set`/`clear`/`setSigned`                        | Önde: varsayılanlar her provider'da ve serverless'ta |
| Session                   | `express-session` (Express'e bağlı)                 | `@leyyo/caller-session`: bellek ya da veritabanı (document) deposu, `regenerate`                               | Önde: Fastify, Lambda ve memory'de de çalışıyor      |
| CSRF                      | `csurf` (artık bakımı yok) ya da topluluk paketleri | `@leyyo/caller-csrf`: double-submit, `CsrfTokenError`                                                          | Önde                                                 |
| Input sanitize            | Yok (`class-validator` + elle)                      | `@leyyo/rule-sanitize`: `@SanitizeHtml`, `@NoOperators`                                                        | Önde                                                 |
| Sıkıştırma                | `compression` (Express)                             | Sunucu seçeneği: Brotli, zstd, gzip                                                                            | Önde: zstd ve her provider                           |
| ETag / 304                | Express'in kendi ETag'i                             | Sunucu seçeneği                                                                                                | Eşit                                                 |
| Server-Timing             | Yok                                                 | Sunucu seçeneği                                                                                                | Önde                                                 |
| İç içe query (`a[b]=1`)   | Express `qs`                                        | `query: 'nested'` (`qs`, prototip key'leri kapalı)                                                             | Eşit                                                 |
| Dosya indirme             | `StreamableFile` + `@Header` ya da `@Res()`         | `@Download({ fileName: (r) => ..., content: (r) => ... })`, `httpDownload.attach`                              | Önde: ad sonuçtan, her provider'da byte              |
| Dosya yükleme             | `@nestjs/platform-express` + multer                 | Yerleşik: `@Upload()`, `HttpFile`, `uploadLimitBytes`                                                          | Eşit                                                 |
| Health ve metrics yolları | `@nestjs/terminus` (yollar uygulamanın)             | `INFRA_HEALTH_PATH`, `INFRA_METRICS_PATH`; OpenTelemetry Collector metrics'i okuyabiliyor                      | Eşit                                                 |

Nest'te bu parçaların çoğu Express middleware'i; Fastify adapter'ında, serverless'ta ya da başka
bir transport'ta ayrı çözüm ister. Leyyo'dakiler `HandlerContext` üzerinden çalıştığı için her
provider'da aynı.

### Hâlâ açık olanlar

| Eksik                                        | Todo              | Not                                                                        |
| -------------------------------------------- | ----------------- | -------------------------------------------------------------------------- |
| Auth (JWT, API key, basic, federated)        | [7] [8]           | Passport sarmalanacak; JWT kontrolü `caller-auth`'ta var; IAM ayrı tasarım |
| OpenTelemetry trace'leri                     | [3] hot           | Metrics endpoint'i hazır; SDK ve span'ler bekliyor                         |
| GraphQL client, `entity-graphql`             | graphql-mono todo | Motor ve call scope hazır                                                  |
| SSE sözleşmesi, API versioning               | [11] [13] low     | Sunucu SSE stream'leri zaten yazıyor; eksik olan sözleşme ve remote        |
| CQRS, event sourcing                         | [14] [15]         | Az kullanılır                                                              |
| Rate limit'in ws, graphql, grpc'de çalışması | [12] low          | HTTP'de hazır                                                              |
| Yol gösteren hatalar, `leyyo migrate nest`   | [5] [4]           | Benimsemeyi kolaylaştırır                                                  |
| Doküman, tutorial, web sitesi                | [20]-[23] (Faz 6) | Bilinçli olarak refactor sonrası                                           |

Teknik olmayan riskler aynı: topluluk ve bus factor.

## Güncelleme (2026-11-09)

İlk karşılaştırmadan bir gün sonra, `docs/todo.md`'deki maddeler de hesaba katılarak.

### Kapanan eksikler

| Konu                 | 2026-11-08                     | Şimdi                                                                                                                                                            | NestJS'e göre              |
| -------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Test kiti            | Faz 3                          | `@leyyo/test`: `testKit.app`, override, `call` (tüm pipeline), `inject`, `remote: true`, `inCall`, `errorOf`, log yakalama, `useTestApp`, `mockOf`, `toFailWith` | Önde                       |
| Durum sızıntısı      | Testte 6-8 `$testReset`        | `testResets`: her paket kendi durumunu kaydeder, tek çağrıda sıfırlanır                                                                                          | Nest'te karşılığı yok      |
| Request scope        | Yok                            | Call scope: `@Injectable({ scope: 'call' })`, `complete`/`fail`/`release`; HTTP, mesajlar, kuyruklar, gRPC, WebSocket, GraphQL operasyonu                        | Önde: zincire bulaşmıyor   |
| ORM köprüsü          | Açık soru                      | orm-mono: Prisma, Mongoose, TypeORM, MikroORM, Drizzle, Sequelize; sql-mono'da knex ve Kysely                                                                    | Eşit, şemalar `@Field`'dan |
| GraphQL              | Client ve entity-graphql eksik | Motor yayında, operasyon başına bir çağrı; client ve `@leyyo/entity-graphql` hâlâ bekliyor                                                                       | Geride (daha az olgun)     |
| Kural ve kavram yükü | Zincir, zorunlu `.attach()`    | `.attach()` opsiyonel, `X.configure(...)`, `X.named('n').configure(...)`; README'ler yeni kullanımda                                                             | Yaklaştı                   |

### Hâlâ açık olanlar (todo numarası ve seviyesi)

| Eksik                                   | Todo                  | NestJS karşılığı             | Etkisi                                                                     |
| --------------------------------------- | --------------------- | ---------------------------- | -------------------------------------------------------------------------- |
| Kimlik doğrulama (JWT, OAuth, API key)  | [7] [8] mid           | Passport ve onlarca strateji | Kısa iş: Passport sarmalanacak, stratejilerin hepsi gelir; listede görünür |
| OpenTelemetry                           | [3] hot               | Topluluk paketleri           | Kısa iş: correlation id ve context hazır; listede görünür                  |
| Rate limiting                           | [12] mid              | `@nestjs/throttler`          | Kısa iş: bir middleware ve Redis sayacı; listede görünür                   |
| Yol gösteren developer hataları         | [5] mid               | Yok                          | Öğrenme eğrisini en çok düşürecek madde                                    |
| Sıkıştırma, SSE, API versioning         | [10] [11] [13] low    | Hazır                        | Çoğu ekip proxy'de çözer; düşük öncelik doğru                              |
| CQRS, event sourcing                    | [14] low, [15] nth    | `@nestjs/cqrs`               | Az kişi kullanır                                                           |
| `leyyo migrate nest`                    | [4] low               | Yok                          | Geçişin en güçlü argümanı olabilir                                         |
| Doküman, tutorial, web sitesi, örnekler | [20]-[23] low (Faz 6) | Çok olgun                    | Benimsemenin en büyük engeli, bilinçli olarak sonda                        |

Bu üç madde (auth, OpenTelemetry, rate limiting) emek olarak küçük; ağırlıkları, bir ekibin
framework seçerken baktığı listede görünür olmalarından geliyor.

### Leyyo'nun yeni öne geçtiği yerler

- **Test:** Nest'te her testte modül kurulur, veritabanı ve kuyruk için hazır bir şey yoktur. Leyyo'da
  her alanın memory driver'ı, tek çağrıyla sıfırlama ve handler'ı tüm pipeline'la sunucusuz çağırma var.
- **Call scope:** Nest'in request scope'u performansı düşürür ve sadece HTTP'de anlamlıdır. Leyyo'nun
  call scope'u singleton'ları bozmaz, her transport'ta çalışır ve commit/rollback'i transport'a bırakır.
- **ORM'ler:** Nest her ORM için ayrı bir entegrasyon paketi ister; Leyyo'da şema tek bir `@Field`
  sınıfından üretilir ve aynı adaptör kalıbı altı ORM'de geçerli.

### Değişmeyenler

Teknik olmayan riskler aynı: topluluk ve bus factor. Dokümanın olmaması ve paketlerin Verdaccio'da
olması bilinçli: refactor sürerken her değişiklik npm'e yeni bir sürüm olarak gitmesin diye. İkisi
de refactor bitince çözülecek, risk değil zamanlama meselesi.

### Güncel öneri sırası

1. **Auth ([7], [8])**: Passport'u sarmalamak (karar 2026-11-09); JWT ve API key ilk stratejiler.
2. **OpenTelemetry ([3])**: correlation id ve context alanları zaten var; trace'e taşımak kısa iş.
3. **Yol gösteren hatalar ([5])**: refactor durulunca, yeni gelenin ilk karşılaştığı on hata.
4. **Rate limiting ([12])**: `@leyyo/caller-limit`, Redis ile.
5. **Refactor bitince getting-started ve tek örnek servis**: Faz 6'nın tamamı değil, ilk 15 dakika.
6. **Public npm ve semver sözü**, ardından `leyyo migrate nest` ([4]).

## Kısaca

Leyyo teknik olarak birçok noktada NestJS'ten daha modern ve daha bütünlüklü. Asıl açığı teknik
değil, ekosistemde: dokümantasyon, topluluk ve tanınırlık. Bir developer bir framework'ü çoğu zaman
en iyisi olduğu için değil, "işe alırken bulunur, takılınca cevabı Google'da var" diye seçer.

## Leyyo'nun avantajları

| Konu                  | Leyyo                                                                                                       | NestJS                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Decorator'lar         | Standart TC39, `reflect-metadata` yok                                                                       | Eski experimental decorator'lar ve `emitDecoratorMetadata` |
| Modüller              | Yok; loader ve lazy unit var                                                                                | `imports` / `exports` / `forwardRef` yükü                  |
| DI                    | Tipli token, string token yok; `@Inject accessor` ile döngüye izin var                                      | Döngüde `forwardRef`, string token'lar yaygın              |
| Validasyon ve dönüşüm | Kendi tip sistemi: cast, validator ve pipe tek geçişte                                                      | `class-validator` ve `class-transformer` dışarıdan geliyor |
| Çıktı güvenliği       | `@Output` beyaz liste; tanımsız alan (ör. password) dışarı çıkmaz                                           | `ClassSerializerInterceptor` unutulursa sızar              |
| Context               | Her yerde ASL, correlation id hazır                                                                         | `nestjs-cls` ile sonradan eklenir                          |
| Config                | Katmanlı, OTA, `@Secret`, audit, rollback                                                                   | `@nestjs/config` oldukça ince                              |
| Log                   | PII maskeleme, ECS, stack kısaltma, OTA ile log seviyesi                                                    | Basit Logger; çoğu ekip pino ekliyor                       |
| Hatalar               | FQN, servisler arası yeniden kurulabilir hata, i18n metinleri                                               | `HttpException`, basit                                     |
| Remote client         | Controller'ın aynası olan tipli client                                                                      | Yok (tRPC veya ts-rest ekleniyor)                          |
| Veri kaynakları       | sql, document, graphdb, vector, search, widecolumn, broker… aynı kalıpta: memory driver ve ortak test suite | Her kütüphanenin entegrasyonu ayrı ve farklı               |
| Serverless            | AWS, Azure ve GCP provider'ları birinci sınıf                                                               | Adapter ile                                                |
| Lifecycle             | `draining` dahil daha zengin aşamalar, süre sınıflandırması, `@Timeout`                                     | Daha basit hook'lar                                        |
| Tutarlılık            | Kurallar, `leyyo generate`, `doctor`                                                                        | CLI var ama daha az kural koyuyor                          |

## Dezavantajlar ve riskler

- **Topluluk ve bus factor:** NestJS'in arkasında çok büyük bir kullanıcı kitlesi, kurslar ve
  StackOverflow cevapları var. Leyyo tek bir kişiye bağlı. Kurumsal bir ekip bunu ilk soru olarak
  sorar.
- **Dokümantasyon henüz yok (Faz 6):** Bu bilinçli bir karar: refactor sürerken API'ler değişiyor,
  o yüzden tutorial, web sayfası ve örnekler bekliyor. Yine de çıkışta benimsenmenin en büyük
  engeli bu olacak; dokümanı olmayan framework denenmez.
- **Constructor injection yok:** TC39'da parametre decorator'ı olmadığı için böyle. Nest'ten gelen
  biri `@Inject accessor x!: T` yazımını yadırgar; `inject()` ise Angular'dan tanıdık.
- **Modül sınırı yok:** Büyük bir uygulamada "her injectable her yerden erişilebilir" olması
  zamanla sınırları bulanıklaştırabilir. Nest'in modülleri hantal ama bir kapsülleme sağlıyor.
- **Request scope yok:** Nest'te var, nadiren gerekiyor ama bazıları arar. Karşılığı karara
  bağlandı (2026-11-08): `@Injectable({ scope: 'call' })`, çağrı bitince transport'un çalıştırdığı
  `complete`, `fail` ve `release` ile (`docs/todo.md`, "call scope"); core ve HTTP 2026-11-09'da yazıldı.
- **Kural ve kavram yükü yüksek:** provider zinciri (`create().x().attach()`), FQN scope,
  category/tags/contexts, rule set'ler. Güçlü ama öğrenme eğrisi dik.
- **Paket sayısı çok fazla:** 36 monorepo var. Bakım, sürüm hizalama ve kırılma riski tek kişiye
  düşüyor.
- **Dağıtım:** Paketler şu an Verdaccio'da. Bu bilinçli bir karar: refactor sürerken API'ler
  değişiyor ve her değişiklik npm'e kalıcı bir sürüm olarak gitmemeli. Refactor bitince npm'e
  çıkılacak; o zamana kadar dışarıdan bir developer kuramaz, ama zaten hedef kitle henüz o değil.

## Eksikler (NestJS'te olup Leyyo'da henüz olmayanlar)

| Eksik                           | Leyyo'daki durumu                       | NestJS karşılığı                                |
| ------------------------------- | --------------------------------------- | ----------------------------------------------- |
| Test kiti                       | Faz 3                                   | `Test.createTestingModule`, `overrideProvider`  |
| Kimlik doğrulama stratejileri   | `caller-auth` Faz 3                     | Passport ile OAuth, SAML, JWT ve daha onlarcası |
| Rate limiting                   | Faz 4                                   | `@nestjs/throttler`                             |
| Sıkıştırma, SSE, API versioning | Faz 4                                   | Hepsi hazır                                     |
| CQRS ve event sourcing          | Faz 4                                   | `@nestjs/cqrs`                                  |
| OpenTelemetry                   | Faz 2'de bekliyor                       | Topluluk paketleri                              |
| GraphQL'in geri kalanı          | `@leyyo/entity-graphql` ve client eksik | `@nestjs/graphql` olgun                         |
| Swagger / OpenAPI               | `leyyo openapi` var                     | `@nestjs/swagger` çok olgun                     |

Açık sorular, tercih kararında çok sorulur:

- Mevcut Express middleware'leri (helmet, passport vb.) Leyyo'da doğrudan kullanılabiliyor mu?
- Prisma, TypeORM, Drizzle gibi tanıdık ORM'lerle bir köprü var mı?

## Developer gözünden kim neyi seçer?

**Leyyo'yu seçecek ekip:**

- Tek tip, kuralları belli, kurumsal bir platform istiyor.
- Birden fazla veritabanı ya da broker kullanıyor ve vendor değiştirebilmek istiyor.
- PII, OTA config, i18n hata metinleri ve observability'yi baştan hazır istiyor.
- Hem Kubernetes hem serverless'a deploy ediyor.

**NestJS'i seçecek ekip:**

- Hızlı eleman bulmak istiyor.
- "Kimse bu seçim yüzünden kovulmaz" güvenini arıyor.
- Hazır entegrasyonlara ve bol dokümana ihtiyaç duyuyor.

Leyyo `@Controller`, `@Get`, `@Injectable` gibi tanıdık isimleri kullanıyor; bu yüzden Nest'ten
geçiş psikolojik olarak kolay olur.

## "NestJS gibi olmak" için öneriler (öncelik sırasıyla)

1. **Refactor bitince ilk iş getting-started ve tek bir örnek servis.** Faz 6'nın tamamı değil, 15
   dakikalık bir tutorial yeter. Refactor sürerken yazılan doküman her değişiklikte eskir; bu
   yüzden şimdilik bekliyor.
2. **"NestJS'ten Leyyo'ya" rehberi yaz:** kavram eşleme tablosu ve aynı servisin iki versiyonu yan
   yana. Bunun da zamanı refactor sonrası.
3. **Test kitini Faz 3'ten öne al.** Nest developer'ının ilk aradığı şeylerden biri.
4. **Auth'u bitir** (`caller-auth` ve en az JWT ile OAuth); kurumsal benimseme bunsuz olmaz.
5. **Paketleri public npm'e çıkar** ve kararlı bir semver sözü ver.
6. **Nest'e karşı benchmark yayınla:** açılış süresi, istek/sn, serverless cold start. TC39 ve lazy
   unit'lerle burada avantaj olabilir.
7. **Bus factor'ü azalt:** katkı rehberi ve bir RFC süreci, tek kişiye bağımlılık algısını kırar.
