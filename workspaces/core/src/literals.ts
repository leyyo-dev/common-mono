// The literals of the package get their FQNs here (the literal files hold only their lists):
// their texts are under these FQNs, and they are `literal` stereotypes.
import { LanguageCodeItems } from './asl/language-code.ts';
import { ConfigKeyCaseItems } from './config/config-key-case.ts';
import { EnvironmentItems } from './config/environment.ts';
import { CallKindItems } from './hook/call-kind.ts';
import { CallRoleItems } from './hook/call-role.ts';
import { MessagingKindItems } from './hook/messaging-kind.ts';
import { MessagingRoleItems } from './hook/messaging-role.ts';
import { LogFormatItems } from './log/log-format.ts';
import { LogLevelItems } from './log/log-level.ts';
import { defineLiteral } from './types/type-registry.ts';
import { ExtraModeItems } from './pipeline/extra-mode.ts';
import { ConnectionDirectionItems } from './provider/connection-direction.ts';
import { TransportTlsItems } from './infra/transport-tls.ts';
import { DeprecationKindItems } from './registry/deprecation-kind.ts';
import { AuditSignalKindItems } from './auth/audit-signal-kind.ts';
import { InputWriteItems } from './auth/input-write.ts';

defineLiteral(LanguageCodeItems, 'leyyo.core.LanguageCode');
defineLiteral(ExtraModeItems, 'leyyo.core.ExtraMode');
defineLiteral(ConfigKeyCaseItems, 'leyyo.core.ConfigKeyCase');
defineLiteral(EnvironmentItems, 'leyyo.core.Environment');
defineLiteral(CallKindItems, 'leyyo.core.CallKind');
defineLiteral(CallRoleItems, 'leyyo.core.CallRole');
defineLiteral(MessagingKindItems, 'leyyo.core.MessagingKind');
defineLiteral(MessagingRoleItems, 'leyyo.core.MessagingRole');
defineLiteral(LogFormatItems, 'leyyo.core.LogFormat');
defineLiteral(LogLevelItems, 'leyyo.core.LogLevel');
defineLiteral(ConnectionDirectionItems, 'leyyo.core.ConnectionDirection');
defineLiteral(TransportTlsItems, 'leyyo.core.TransportTls');
defineLiteral(DeprecationKindItems, 'leyyo.core.DeprecationKind');
defineLiteral(AuditSignalKindItems, 'leyyo.core.AuditSignalKind');
defineLiteral(InputWriteItems, 'leyyo.core.InputWrite');
