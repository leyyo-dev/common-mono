# Leyyo ve NestJS

Leyyo'nun NestJS ile karşılaştırması (2026-11-08). Kaynak: `docs/STATUS.md`, `docs/todo.md` ve
leyyo/server-mono'daki bir controller örneği. Bilinmeyen noktalar ayrıca belirtildi.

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
- **Dağıtım:** Paketler şu an çoğunlukla Verdaccio'da. Dışarıdan bir developer npm'den kuramazsa
  deneyemez.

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
