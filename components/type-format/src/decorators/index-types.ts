import {Dict} from "@leyyo/common";
import validator from "validator";

export interface AlphaOpt {
    locale?: validator.AlphaLocale;
    ignore?: string | RegExp;
}
export interface AlphanumericOpt extends Dict {
    locale?: validator.AlphanumericLocale;
    ignore?: string | RegExp;
}
export interface Base64Opt extends Dict {
    urlSafe?: boolean;
}
export interface ByteLengthOpt extends Dict {
    min?: number;
    max?: number;
}
export interface DecimalOpt extends Dict {
    minDigits?: number;
    maxnDigits?: number;
}
export interface EmailOpt extends Dict {
    /**
     * If `allow_display_name` is set to `true`, the validator will also match `Display Name <email-address>`.
     *
     * @default false
     */
    allowDisplayName?: boolean; // allow_display_name
    /**
     * If `require_display_name` is set to `true`, the validator will reject strings without the format `Display Name <email-address>`.
     *
     * @default false
     */
    requireDisplayName?: boolean; // require_display_name
    /**
     * If `allow_utf8_local_part` is set to `false`, the validator will not allow any non-English UTF8 character in email address' local part.
     *
     * @default true
     */
    allowUtf8LocalPart?: boolean; // allow_utf8_local_part
    /**
     * If `require_tld` is set to `false`, e-mail addresses without having TLD in their domain will also be matched.
     *
     * @default true
     */
    requireTld?: boolean; // require_tld
    /**
     * If `ignore_max_length` is set to `true`, the validator will not check for the standard max length of an email.
     *
     * @default false
     */
    ignoreMaxLength?: boolean; // ignore_max_length
    /**
     * If `allow_ip_domain` is set to `true`, the validator will allow IP addresses in the host part.
     *
     * @default false
     */
    allowIpDomain?: boolean; // allow_ip_domain
    /**
     * If `domain_specific_validation` is `true`, some additional validation will be enabled,
     * e.g. disallowing certain syntactically valid email addresses that are rejected by GMail.
     *
     * @default false
     */
    domainSpecificValidation?: boolean; // domain_specific_validation
    /**
     *  If host_blacklist is set to an array of strings
     *  and the part of the email after the @ symbol matches one of the strings defined in it,
     *  the validation fails.
     */
    hostBlacklist?: string[]; // host_blacklist
}
export interface FolderOpt extends Dict {
    canBeAbsolute?: boolean;
    isLinux?: boolean;
    restricted?: boolean;
}
export interface FqdnOpt extends Dict {
    /**
     * @default true
     */
    requireTld?: boolean; // require_tld
    /**
     * @default false
     */
    allowUnderscores?: boolean; // allow_underscores
    /**
     * @default false
     */
    allowTrailingDot?: boolean; // allow_trailing_dot
    /**
     * @default false
     */
    allowNumericTld?: boolean; // allow_numeric_tld
    /**
     * If `allow_wildcard` is set to true, the validator will allow domain starting with `*.` (e.g. `*.example.com` or `*.shop.example.com`).
     * @default false
     */
    allowWildcard?: boolean; // allow_wildcard
}
export interface HashOpt extends Dict {
    algorithm?: validator.HashAlgorithm;
}
export interface HostOpt extends Dict {
    ports?: Array<number>;
}
export interface HostSchemeOpt extends Dict {
    schemes?: Array<string>;
    ports?: Array<number>;
}
export interface ImeiOpt extends Dict {
    allowHyphens?: boolean; // allow_hyphens
}
export type IpAddressVersion = 4 | '4' | 6 | '6';
export interface IpOpt extends Dict {
    version?: IpAddressVersion;
}
export interface IsrcOpt extends Dict {
    useHyphens?: boolean;
}
export interface IssnOpt extends Dict {
    /**
     * If `case_sensitive` is `true`, ISSNs with a lowercase `x` as the check digit are rejected.
     *
     * @default false
     */
    caseSensitive?: boolean; // case_sensitive
    /**
     * @default false
     */
    requireHyphen?: boolean; //require_hyphen
}
export interface LocaleDateOpt extends Dict {
    /**
     * @default false
     */
    format?: string;
    /**
     * If strictMode is set to true,
     * the validator will reject inputs different from format.
     *
     * @default false
     */
    strictMode?: boolean;
    /**
     * `delimiters` is an array of allowed date delimiters
     *
     * @default ['/', '-']
     */
    delimiters?: string[];
}
export interface MacOpt extends Dict {
    /**
     * If `no_colons` is `true`, the validator will allow MAC addresses without the colons.
     * Also, it allows the use of hyphens or spaces.
     *
     * e.g. `01 02 03 04 05 ab` or `01-02-03-04-05-ab`.
     *
     * @default false
     */
    noColons?: boolean;
}
export interface MimeOpt extends Dict {
    prefixes?: Array<string>;
}
export interface NanoIdOpt extends Dict {
    length?: number;
    nonSecure?: boolean;
    alphabet?: string;
    defaultSize?: number;
}
export interface PassportOpt extends Dict {
    country?: string;
}
export interface PortOpt extends Dict {
    onlyAllowed?: Array<number>;
}
export interface RgbColorOpt extends Dict {
    includePercentValues?: boolean;
}
export interface StripLowOpt extends Dict {
    keepNewLines?: boolean;
}
export interface UrlOpt extends Dict {
    /**
     * @default ['http','https','ftp']
     */
    protocols?: string[];
    /**
     * @default true
     */
    requireTld?: boolean; // require_tld
    /**
     * @default false
     */
    requireProtocol?: boolean; // require_protocol
    /**
     * @default true
     */
    requireHost?: boolean; // require_host
    /**
     * if set as true isURL will check if port is present in the URL
     * @default false
     */
    requirePort?: boolean; // require_port
    /**
     * @default true
     */
    requireValidProtocol?: boolean; // require_valid_protocol
    /**
     * @default false
     */
    allowUnderscores?: boolean; // allow_underscores
    /**
     * @default false
     */
    hostWhitelist?: Array<string | RegExp>; // host_whitelist
    /**
     * @default false
     */
    hostBlacklist?: Array<string | RegExp>; // host_blacklist
    /**
     * @default false
     */
    allowTrailingDot?: boolean; // allow_trailing_dot
    /**
     * @default false
     */
    allowProtocolRelativeUrls?: boolean; // allow_protocol_relative_urls
    /**
     * @default false
     */
    disallowAuth?: boolean; // disallow_auth
    /**
     * @default true
     */
    allowFragments?: boolean; // allow_fragments
    /**
     * @default true
     */
    allowQueryComponents?: boolean; // allow_query_components
}
