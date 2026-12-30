---
id: hooks
title: "AppSec Hooks"
sidebar_label: "Hooks"
description: "Hook into the CrowdSec WAF at runtime with the on_load, pre_eval, post_eval and on_match phases to change rule behavior, enrich events and control remediation."
sidebar_position: 4
---

The Application Security Component lets you hook into different stages to change behavior at runtime.

Hooks run in six phases:

- `on_load`: Called just after the rules have been loaded into the engine.
- `pre_eval`: Called after a request has been received but before the rules are evaluated.
- `post_eval`: Called after the rules have been evaluated.
- `on_match`: Called after a successful match of a rule. If multiple rules match, this hook is called only once.
- `on_challenge`: Called for in-band requests carrying a valid challenge cookie, with the decoded `fingerprint` object available. See [Bot detection hooks reference](bot_detection/hooks.md#on_challenge). (In-band only.)
- `on_challenge_submit`: Called when a client POSTs a challenge response to `/crowdsec-internal/challenge/submit`, after crypto validation and fingerprint decryption. See [Bot detection hooks reference](bot_detection/hooks.md#on_challenge_submit). (In-band only.)

## Using hooks

Hooks are configured in your AppSec config file.

The `on_load` hook only supports `apply`, while other hooks support `filter` and `apply`.

Both `filter` and `apply` of the same phase have access to the same helpers.

Request hooks are declared under the phase they belong to:

```yaml
inband:
  on_match:
    - filter: 1 == 1
      apply:
        - valid expression
        - valid expression
```

If the filter returns `true`, each expression in the `apply` section is executed.

`pre_eval`, `post_eval` and `on_match` can be declared in the `inband` or the `outofband` block, and run only for the pass they belong to. `on_challenge` and `on_challenge_submit` are in-band only. `on_load` is not phase-scoped: it runs once at startup and stays at the top level.

Each hook is described once below, and behaves the same in either block.

<!-- once https://github.com/crowdsecurity/crowdsec-docs/issues/555 is fixed, document on_success-->

### `on_load`

This hook is intended to be used to disable rules at loading (eg, to temporarily disable a rule that is causing false positives).

#### Available helpers

| Helper Name                    | Type                                    | Description                                                                                                                                                           |
| ------------------------------ | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RemoveInBandRuleByName`       | `func(name str)`                         | Disable the named in-band rule                                                                                                                                        |
| `RemoveInBandRuleByTag`        | `func(tag str)`                         | Disable the in-band rule identified by the tag (multiple rules can have the same tag)                                                                                 |
| `RemoveInBandRuleByID`         | `func(id int)`                          | Disable the in-band rule identified by the ID                                                                                                                         |
| `RemoveOutBandRuleByName`      | `func(tag str)`                         | Disable the named out-of-band rule                                                                                                                                    |
| `RemoveOutBandRuleByTag`       | `func(tag str)`                         | Disable the out-of-band rule identified by the tag (multiple rules can have the same tag)                                                                             |
| `RemoveOutBandRuleByID`        | `func(id int)`                          | Disable the out-of-band rule identified by the ID                                                                                                                     |
| `SetRemediationByTag`          | `func(tag str, remediation string)`     | Change the remediation of the in-band rule identified by the tag (multiple rules can have the same tag)                                                               |
| `SetRemediationByID`           | `func(id int, remediation string)`      | Change the remediation of the in-band rule identified by the ID                                                                                                       |
| `SetRemediationByName`         | `func(name str, remediation string)`    | Change the remediation of the in-band rule identified by the name                                                                                                     |
| `LoadAPISchemaWithName`        | `func(ref str, filename str)`           | Load an OpenAPI schema from `<data_dir>/schemas/<filename>` and register it under `ref`. See [OpenAPI Schema Validation](api_validation.md).                          |
| `LoadAPISchemaWithOptions`     | `func(ref str, filename str, opts map)` | Same as `LoadAPISchemaWithName` but accepts per-schema policy overrides (`on_route_not_found`, `on_method_not_allowed`).                                              |
| `RegisterAPISchemaBodyDecoder` | `func(content_type str, decoder str)`   | Enable a non-default body decoder for a Content-Type. See [available decoders](api_validation.md#body-decoders).                                                      |
| `SetMaxBodySize`               | `func(size int)`                        | Set the maximum request body size (in bytes) buffered and inspected by the engine. Defaults to 10MB. See [Request body size handling](#request-body-size-handling)    |
| `SetBodySizeExceededAction`    | `func(action str)`                      | Set what happens when a request body exceeds the maximum size: `drop` (default), `partial`, or `allow`. See [Request body size handling](#request-body-size-handling) |
| `SetArgumentsLimit`            | `func(limit int)`                       | Set the maximum number of arguments the engine inspects, in the query string and in the body, for both bands. Defaults to 1000. See [Arguments limit](#arguments-limit) |
| `SetBodyDecompression`         | `func(enabled bool)`                    | Enable or disable decompression of compressed request bodies before inspection. Enabled by default. See [Compressed request bodies](#compressed-request-bodies) |
| `SetChallengeDifficulty`       | `func(level str)`                       | Set the default proof-of-work difficulty for every challenge served by this config. Valid levels: `"disabled"`, `"low"`, `"medium"` (default), `"high"`, `"impossible"`. See [Challenge difficulty levels](bot_detection/hooks.md#challenge-difficulty-levels). Per-request overrides are available in `pre_eval` / `post_eval` / `on_challenge`. |

##### Example

```yaml
name: crowdsecurity/my-appsec-config
default_remediation: ban
inband_rules:
  - crowdsecurity/base-config
  - crowdsecurity/vpatch-*
on_load:
  - apply:
      - RemoveInBandRuleByName("my_rule")
      - SetRemediationByTag("my_tag", "captcha")
```

### `pre_eval`

This hook is intended to be used to disable rules only for this particular request (eg, to disable a rule for a specific IP).

#### Available helpers

| Helper Name                 | Type                                 | Description                                                                                                                                                                                                                                                     |
| --------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RemoveInBandRuleByName`    | `func(tag str)`                      | Disable the named in-band rule                                                                                                                                                                                                                                  |
| `RemoveInBandRuleByTag`     | `func(tag str)`                      | Disable the in-band rule identified by the tag (multiple rules can have the same tag)                                                                                                                                                                           |
| `RemoveInBandRuleByID`      | `func(id int)`                       | Disable the in-band rule identified by the ID                                                                                                                                                                                                                   |
| `RemoveOutBandRuleByName`   | `func(tag str)`                      | Disable the named out-of-band rule                                                                                                                                                                                                                              |
| `RemoveOutBandRuleByTag`    | `func(tag str)`                      | Disable the out-of-band rule identified by the tag (multiple rules can have the same tag)                                                                                                                                                                       |
| `RemoveOutBandRuleByID`     | `func(id int)`                       | Disable the out-of-band rule identified by the ID                                                                                                                                                                                                               |
| `IsInBand`                  | `bool`                               | `true` if the request is in the in-band processing phase                                                                                                                                                                                                        |
| `IsOutBand`                 | `bool`                               | `true` if the request is in the out-of-band processing phase                                                                                                                                                                                                    |
| `SetRemediationByTag`       | `func(tag str, remediation string)`  | Change the remediation of the in-band rule identified by the tag (multiple rules can have the same tag)                                                                                                                                                         |
| `SetRemediationByID`        | `func(id int, remediation string)`   | Change the remediation of the in-band rule identified by the ID                                                                                                                                                                                                 |
| `SetRemediationByName`      | `func(name str, remediation string)` | Change the remediation of the in-band rule identified by the name                                                                                                                                                                                               |
| `req`                       | `http.Request`                       | Original HTTP request received by the remediation component                                                                                                                                                                                                     |
| `DropRequest`               | `func(reason str)`                   | Stop processing the request immediately and instruct the remediation component to block the request. See [`DropRequest` and `SkipProcessing`](#droprequest-and-skipprocessing)                                                                                 |
| `SkipProcessing`            | `func(reason str)`                   | Stop processing the request immediately and let it through, without generating an event or an alert. See [`DropRequest` and `SkipProcessing`](#droprequest-and-skipprocessing)                                                                                  |
| `DisableBodyInspection`     | `func()`                             | Skip body inspection for the current request (also bypasses the maximum body size check). See [Request body size handling](#request-body-size-handling)                                                                                                         |
| `AllowProtocolError`        | `func(kind str)`                     | Let the current request be evaluated despite a protocol error of this kind (`ProtocolErrorMalformedURI` or `ProtocolErrorTooManyArgs`), instead of dropping it. See [Protocol errors](#protocol-errors) |
| `ProtocolErrors`            | `[]string`                           | Kinds of the protocol errors found in the request before evaluation (`"malformed_uri"`). See [Protocol errors](#protocol-errors) |
| `HeadersIncomplete`         | `bool`                               | `true` if the remediation component received headers that it could not forward. Always `false` with [protocol v1](protocol.md). See [Incomplete headers](#incomplete-headers) |
| `HeadersRebuilt`            | `bool`                               | `true` if the order and case of the headers are not the client's, because the remediation component doesn't have access to them. Only set with [protocol v2](protocol_v2.md): always `false` with v1, which never keeps them |
| `ValidateRequestWithSchema` | `func(ref str) bool`                 | Validate the current request against an OpenAPI schema previously loaded under `ref` (returns `true` on success). On failure, structured details are published to `hook_vars` (see [OpenAPI Schema Validation](api_validation.md#validation-result-variables)). |
| `RateLimit`                 | `func(key str, limit str, source str?) bool` | Rate limit the current request under `key` (eg, `"5/m"`), per client IP or per `source` value. Over the limit, the request is blocked with a `429` and `true` is returned. In-band only. See [Rate Limiting](rate_limiting.md).                                     |
| `hook_vars`                 | `map[string]string`                  | Per-request scratch space shared with later hooks and propagated to the resulting event. Helpers such as `ValidateRequestWithSchema` publish their results here.                                                                                                |
| `GrantChallengeCookie`      | `func(reason str, ttl str?)`         | Mint a valid challenge cookie for this client (allowlist escape hatch for trusted user-agents or internal probes). `reason` is recorded in logs (≤256 bytes); optional `ttl` (a Go duration like `"24h"`) overrides the configured `cookie_ttl`.                 |
| `SetChallengeDifficulty`    | `func(level str)`                    | Override the proof-of-work difficulty for this request. Valid levels: `"disabled"`, `"low"`, `"medium"` (default), `"high"`, `"impossible"`. See [Challenge difficulty levels](bot_detection/hooks.md#challenge-difficulty-levels).                                                    |
| `SetChallengeTitle`         | `func(title str)`                    | Set the title of the challenge page served for this request. See [Custom challenge page](bot_detection/custom_page.md#set-the-title-meta-tags-and-variables).                                                                                                    |
| `SetChallengeMeta`          | `func(key str, value str)`           | Add a `<meta>` tag to the challenge page served for this request. See [Custom challenge page](bot_detection/custom_page.md#set-the-title-meta-tags-and-variables).                                                          |
| `SetChallengeTemplateVar`   | `func(name str, value str)`          | Set `{{.Vars.name}}` for a [custom challenge page](bot_detection/custom_page.md#set-the-title-meta-tags-and-variables) served for this request.                                                                                                                  |
| `MatchKnownBot`             | `func(ip str, ua str, path str, ...files str) bool` | `true` if the request matches a bot definition in one of the named `files` (verified by IP range or forward-confirmed reverse DNS). Used to skip the challenge for known-good crawlers. See [Known bots](bot_detection/hooks.md#known-bots).                          |
| `ExemptFromChallenge`       | `func(reason str)`                   | Exempt the current request from the challenge without minting a cookie (this request only). `reason` labels the exemption in logs and metrics. See [Known bots](bot_detection/hooks.md#known-bots).                                                                                    |
| `HasValidChallengeCookie`   | `func() bool`                        | `true` if the request has already cleared the challenge: it presented a valid `__crowdsec_challenge` cookie, or an earlier hook exempted it. A cookie minted during this very request does not count. See [`HasValidChallengeCookie`](bot_detection/hooks.md#hasvalidchallengecookie).           |
| `SetRemediation`            | `func(remediation str)`              | Pre-set the remediation applied **if** this request ends up being blocked (a rule matches, or `DropRequest()` fires). It does not block the request on its own. See [`SetRemediation*`](#setremediation)                                                                          |
| `SetReturnCode`             | `func(code int)`                     | Pre-set, in the same way, the HTTP code returned to the user if the request ends up being blocked                                                                                                                                                                                |
| `fingerprint`               | `object`                             | The decoded challenge fingerprint when the request carries a valid challenge cookie (`on_challenge` runs before `pre_eval` and populates it), `nil` otherwise. See [The `fingerprint` object](bot_detection/hooks.md#the-fingerprint-object).                                     |
| Score helpers               |                                      | `AddRequestScore`, `RequestScore`, `RequestScoreReasons`, `RequestScoreDetail`, `RequestScoreFor`, `RequestScoreCategories`, `SetRequestScore` accumulate a per-request score you can act on later. See [Request scoring](bot_detection/hooks.md#request-scoring).                                                                   |

#### Example

```yaml
name: crowdsecurity/my-appsec-config
default_remediation: ban
inband:
  rules:
    - crowdsecurity/base-config
    - crowdsecurity/vpatch-*
  pre_eval:
    - filter: req.RemoteAddr == "192.168.1.1"
      apply:
        - RemoveInBandRuleByName("my_rule")
```

#### `DropRequest` and `SkipProcessing`

Both helpers end the current pass early: no WAF rule is evaluated for the request in this pass. `post_eval` hooks still run.

- `DropRequest(reason)` blocks the request with the config's default remediation, and generates an event (and an alert, in-band) as a rule match would.
- `SkipProcessing(reason)` lets the request through with the default pass response, and generates neither an event nor an alert. Use it to exclude requests you don't want inspected at all, for example health checks.

Only the current pass is affected: skipping a request in-band doesn't prevent the out-of-band rules from evaluating it, and the other way round. Use `SkipProcessing` in both blocks to exclude a request entirely.

The first decision wins: once a request has been dropped or skipped in a pass, further calls to either helper are ignored with a warning, and `SendChallenge()` becomes a no-op. `reason` is recorded in the debug logs.

```yaml
name: my/skip-health-checks
inband:
  pre_eval:
    - filter: req.URL.Path == "/healthz"
      apply:
        - SkipProcessing("health check")
outofband:
  pre_eval:
    - filter: req.URL.Path == "/healthz"
      apply:
        - SkipProcessing("health check")
```

### `post_eval`

This hook is mostly intended for debugging or threat-hunting purposes.

#### Available helpers

| Helper Name              | Type                          | Description                                                                                                                                                                                                                                                     |
| ------------------------ | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IsInBand`               | `bool`                        | `true` if the request is in the in-band processing phase                                                                                                                                                                                                        |
| `IsOutBand`              | `bool`                        | `true` if the request is in the out-of-band processing phase                                                                                                                                                                                                    |
| `DumpRequest`            | `func()`                      | Dump the request to a file                                                                                                                                                                                                                                      |
| `DumpFingerprint`        | `func(label str) str`         | Append the decoded challenge fingerprint (plus request context) as one JSONL line to a dump file, for offline analysis. Returns the file path. See [DumpFingerprint](bot_detection/hooks.md#dumpfingerprint).                                                                          |
| `req`                    | `http.Request`                | Original HTTP request received by the remediation component                                                                                                                                                                                                     |
| `SendChallenge`          | `func()`                      | Instruct the AppSec component to serve a JavaScript challenge for this request. No-op if the request already carries a valid challenge cookie. See [Bot detection](bot_detection/intro.md).                                                                     |
| `GrantChallengeCookie`   | `func(reason str, ttl str?)`  | Mint a valid challenge cookie for this client (allowlist escape hatch for trusted user-agents or internal probes). `reason` is recorded in logs (≤256 bytes); optional `ttl` (a Go duration like `"24h"`) overrides the configured `cookie_ttl`.                 |
| `SetChallengeDifficulty` | `func(level str)`             | Override the proof-of-work difficulty for this request. Valid levels: `"disabled"`, `"low"`, `"medium"` (default), `"high"`, `"impossible"`. See [Challenge difficulty levels](bot_detection/hooks.md#challenge-difficulty-levels).                                                    |
| `SetChallengeTitle`      | `func(title str)`             | Set the title of the challenge page. Only takes effect before `SendChallenge()`. See [Custom challenge page](bot_detection/custom_page.md#set-the-title-meta-tags-and-variables).                                                                               |
| `SetChallengeMeta`       | `func(key str, value str)`    | Add a `<meta>` tag to the challenge page. Only takes effect before `SendChallenge()`. See [Custom challenge page](bot_detection/custom_page.md#set-the-title-meta-tags-and-variables).                                                                          |
| `SetChallengeTemplateVar` | `func(name str, value str)`  | Set `{{.Vars.name}}` for a custom challenge page. Only takes effect before `SendChallenge()`. See [Custom challenge page](bot_detection/custom_page.md#set-the-title-meta-tags-and-variables).                                                                  |
| `MatchKnownBot`          | `func(ip str, ua str, path str, ...files str) bool` | `true` if the request matches a bot definition in one of the named `files` (verified by IP range or forward-confirmed reverse DNS). See [Known bots](bot_detection/hooks.md#known-bots).                                                                       |
| `ExemptFromChallenge`    | `func(reason str)`            | Exempt the current request from the challenge without minting a cookie (this request only). `reason` labels the exemption in logs and metrics. See [Known bots](bot_detection/hooks.md#known-bots).                                                                                    |
| `HasValidChallengeCookie` | `func() bool`               | `true` if the request has already cleared the challenge: it presented a valid `__crowdsec_challenge` cookie, or an earlier hook exempted it. A cookie minted during this very request does not count. See [`HasValidChallengeCookie`](bot_detection/hooks.md#hasvalidchallengecookie).                          |
| `fingerprint`            | `object`                      | The decoded challenge fingerprint when the request carries a valid challenge cookie, `nil` otherwise. See [The `fingerprint` object](bot_detection/hooks.md#the-fingerprint-object).                                                                                             |
| `hook_vars`              | `map[string]string`           | Per-request scratch space shared with the other hooks and propagated to the resulting event                                                                                                                                                                                     |
| Score helpers            |                               | `AddRequestScore`, `RequestScore`, `RequestScoreReasons`, `RequestScoreDetail`, `RequestScoreFor`, `RequestScoreCategories`, `SetRequestScore` accumulate a per-request score you can act on later. See [Request scoring](bot_detection/hooks.md#request-scoring).                                                                   |

#### DumpRequest

In order to make `DumpRequest` write your request to a file, you have to call `DumpRequest().ToJSON()`, which will create a file in the OS temporary directory (eg, `/tmp` on Linux) with the following format: `crowdsec_req_dump_<RANDOM_PART>.json`.

You can configure what is dumped with the following options:

- `DumpRequest().NoFilters()`: Clear any previous filters (ie. dump everything)
- `DumpRequest().WithEmptyHeadersFilters()`: Clear the headers filters, ie. dump all the headers
- `DumpRequest().WithHeadersContentFilter(regexp string)`: Add a filter on the content of the headers, ie. dump only the headers that _do not_ match the provided regular expression
- `DumpRequest().WithHeadersNameFilter(regexp string)`: Add a filter on the name of the headers, ie. dump only the headers that _do not_ match the provided regular expression
- `DumpRequest().WithNoHeaders()`: Do not dump the request headers
- `DumpRequest().WithHeaders()`: Dump all the request headers (override any previous filter)
- `DumpRequest().WithBody()`: Dump the request body
- `DumpRequest().WithNoBody()`: Do not dump the request body
- `DumpRequest().WithEmptyArgsFilters()`: Clear the query parameters filters, ie. dump all the query parameters
- `DumpRequest().WithArgsContentFilter(regexp string)`: Add a filter on the content of the query parameters, ie. dump only the query parameters that _do not_ match the provided regular expression
- `DumpRequest().WithArgsNameFilter(regexp string)`: Add a filter on the name of the query parameters, ie. dump only the query parameters that _do not_ match the provided regular expression

By default, everything is dumped.
All regexps are case-insensitive.

You can chain the options, for example:

```
DumpRequest().WithNoBody().WithArgsNameFilter("var1").WithArgsNameFilter("var2").ToJSON()
```

This will discard the body of the request, remove the query parameters `var1` and `var2` from the dump, and dump everything else.

#### Example

```yaml
name: crowdsecurity/my-appsec-config
default_remediation: ban
inband:
  rules:
    - crowdsecurity/base-config
    - crowdsecurity/vpatch-*
  post_eval:
    - apply:
        - DumpRequest().NoFilters().WithBody().ToJSON()
```

### `on_match`

This hook is intended to be used to change the behavior of the engine after a match (eg, to change the remediation that will be used dynamically).

#### Available helpers

| Helper Name      | Type                       | Description                                                                                                   |
| ---------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `SetRemediation` | `func(remediation string)` | Change the remediation that will be returned to the remediation component                                     |
| `SetReturnCode`  | `func(code int)`           | Change the HTTP code that will be returned to the remediation component                                       |
| `CancelAlert`    | `func()`                   | Prevent the Application Security Component from creating a CrowdSec alert                                         |
| `SendAlert`      | `func()`                   | Force the Application Security Component to create a crowdsec alert                                           |
| `CancelEvent`    | `func()`                   | Prevent the Application Security Component to create a crowdsec event                                         |
| `SendEvent`      | `func()`                   | Force the Application Security Component to create a crowdsec event                                           |
| `DumpRequest`    | `func()`                   | Dump the request to a file (see previous section for detailed usage)                                          |
| `IsInBand`       | `bool`                     | `true` if the request is in the in-band processing phase                                                      |
| `IsOutBand`      | `bool`                     | `true` if the request is in the out-of-band processing phase                                                  |
| `evt`            | `types.Event`              | [The event that has been generated](/expr/event.md#appsec-helpers) by the Application Security Component |
| `req`            | `http.Request`             | Original HTTP request received by the remediation component                                                   |
| `MatchKnownBot` | `func(ip str, ua str, path str, ...files str) bool` | `true` if the request matches a bot definition in one of the named `files`. See [Known bots](bot_detection/hooks.md#known-bots).                  |
| `ExemptFromChallenge` | `func(reason str)`    | Exempt the current request from the challenge without minting a cookie (this request only). `reason` labels the exemption in logs and metrics. See [Known bots](bot_detection/hooks.md#known-bots). |
| `HasValidChallengeCookie` | `func() bool`     | `true` if the request has already cleared the challenge: it presented a valid `__crowdsec_challenge` cookie, or an earlier hook exempted it. A cookie minted during this very request does not count. See [`HasValidChallengeCookie`](bot_detection/hooks.md#hasvalidchallengecookie). |
| `hook_vars`     | `map[string]string`        | Per-request scratch space shared with the other hooks and propagated to the resulting event                                                                   |
| Score helpers | | `AddRequestScore`, `RequestScore`, `RequestScoreReasons`, `RequestScoreDetail`, `RequestScoreFor`, `RequestScoreCategories`, `SetRequestScore` accumulate a per-request score you can act on later. See [Request scoring](bot_detection/hooks.md#request-scoring). |

#### Example

```yaml
name: crowdsecurity/my-appsec-config
default_remediation: ban
inband:
  rules:
    - crowdsecurity/base-config
    - crowdsecurity/vpatch-*
  on_match:
    - filter: req.RemoteAddr == "192.168.1.1"
      apply:
        - CancelAlert()
        - CancelEvent()
    - filter: |
        any(evt.Appsec.MatchedRules, #.name == "crowdsecurity/vpatch-env-access") and
        req.RemoteAddr == "192.168.1.1"
      apply:
        - SetRemediation("allow")
    - filter: evt.Appsec.MatchedRules.GetURI() contains "/foobar/"
      apply:
        - SetRemediation("allow")
```

### `on_challenge`

Called for in-band requests carrying a valid `__crowdsec_challenge` cookie, with the decoded `fingerprint` object available — the right place to apply per-request decisions based on what the challenge learned about the client. **In-band only.**

See [Bot detection → Hooks reference → `on_challenge`](bot_detection/hooks.md#on_challenge) for the available helpers, the `fingerprint` object, and examples.

### `on_challenge_submit`

Called when a client POSTs a challenge response to `/crowdsec-internal/challenge/submit`, after crypto validation and fingerprint decryption but before the success cookie is issued — the right place to refuse cookies to clients identified as automation. **In-band only.**

See [Bot detection → Hooks reference → `on_challenge_submit`](bot_detection/hooks.md#on_challenge_submit) for the available helpers and examples.

### Legacy flat hooks

Hooks can also be declared at the top level, outside any phase block. Those run in **both** passes, so they need `IsInBand` / `IsOutBand` to tell the passes apart:

```yaml
on_match:
  - filter: IsInBand && req.RemoteAddr == "192.168.1.1"
    apply:
      - CancelAlert()
```

Both forms are supported and can be mixed: for a given phase, top-level hooks run first, then those of the matching block. Prefer the phase-scoped form for new configurations.

## Detailed Helpers Information

### `SetRemediation*`

When using `SetRemediation*` helpers, the only special value is `allow`: the remediation component won't block the request.
Any other values (including `ban` and `captcha`) are transmitted as-is to the remediation component.

### Request body size handling

Before the request body is handed over to the rules engine, the Application Security Component reads it into memory itself. To protect the engine from oversized requests, the body is bounded by a maximum size (defaults to **10MB**).

This limit is independent from the Coraza-level [`request_body_in_memory_limit`](configuration.md#inband_options) option: it controls how much of the body CrowdSec buffers in the first place, before any rule is evaluated.

You can tune this behavior from an `on_load` hook:

- `SetMaxBodySize(size)` sets the maximum body size, in bytes. The value must be a positive integer.
- `SetBodySizeExceededAction(action)` controls what happens when a body exceeds the maximum size:

  | Action           | Behavior                                                                                                                                                   |
  | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `drop` (default) | The request is blocked using the default remediation, without inspecting the body.                                                                         |
  | `partial`        | The body is truncated to the maximum size and the kept portion is inspected. Content beyond the truncation point is discarded and will not match any rule. |
  | `allow`          | The body is not inspected and the request is allowed to proceed (other zones are still evaluated).                                                         |

```yaml
name: crowdsecurity/my-appsec-config
default_remediation: ban
inband_rules:
  - crowdsecurity/base-config
on_load:
  - apply:
      - SetMaxBodySize(20971520) # 20MB
      - SetBodySizeExceededAction("partial")
```

#### Compressed request bodies

> Available since 1.8.3

When a request has a `Content-Encoding` header, the Application Security Component decompresses the body before inspecting it, so rules match the decompressed content. Supported encodings are `gzip`, `x-gzip` and `deflate`. `identity` is ignored.

- Several encodings can be stacked, either in one header (`Content-Encoding: gzip, deflate`) or in several headers. They are undone in reverse order, up to 3 layers. A body with more layers is inspected as received.
- The maximum body size applies to the decompressed data too, layer by layer, and the [`SetBodySizeExceededAction`](#request-body-size-handling) action applies when it's exceeded. A small compressed body that expands past the limit is dropped by default, truncated with `partial`, or not inspected with `allow`.
- If the body can't be decompressed (unsupported encoding, invalid data, data after the end of the compressed stream, a gzip header with name, comment or extra fields), CrowdSec logs a warning and inspects the body as received.

Decompression is enabled by default. To disable it, and inspect bodies as received, call `SetBodyDecompression(false)` from an `on_load` hook:

```yaml
on_load:
  - apply:
      - SetBodyDecompression(false)
```

#### `DisableBodyInspection`

`DisableBodyInspection()` can be called from a `pre_eval` hook to skip body inspection for the current request only. When body inspection is disabled:

- the request body is not read or processed, so body-based zones (`BODY_ARGS`, `RAW_BODY`, …) won't match;
- the maximum body size check is bypassed as well: a request that would otherwise be dropped for exceeding the limit is allowed through, because the operator has explicitly accepted that this body won't be processed.

```yaml
pre_eval:
  - filter: req.URL.Path startsWith "/upload"
    apply:
      - DisableBodyInspection()
```

### Incomplete headers

With [protocol v2](protocol_v2.md), a remediation component reports when a request has headers that it could not forward, for example because its platform limits their number. The WAF can't inspect these headers. By default, the request is evaluated without them, a warning is logged, and the `cs_appsec_incomplete_headers_total` [metric](/observability/prometheus.md) is incremented.

To block these requests instead:

```yaml
pre_eval:
  - filter: IsInBand && HeadersIncomplete
    apply:
      - DropRequest("incomplete headers")
```

### Protocol errors

> Available since 1.8.3

Some requests break the HTTP protocol in a way that keeps the WAF from inspecting them reliably. The Application Security Component drops them by default, as if a `pre_eval` hook had called [`DropRequest`](#droprequest-and-skipprocessing): the request is blocked with the config's default remediation, an event (and an alert, in-band) is generated, and the logs show `protocol error <kind>`.

| Kind            | Constant                    | Detected when                                                                                                                                                             |
| --------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `malformed_uri` | `ProtocolErrorMalformedURI` | The request URI can't be parsed as a request target, or it carries a scheme (`http://host/path`).                                                                        |
| `too_many_args` | `ProtocolErrorTooManyArgs`  | The request has more arguments than the [arguments limit](#arguments-limit). The engine ignores the arguments over the limit, so no rule would see them. Checked on the query string, before any rule runs, and after the body is processed. |

The check runs after the `pre_eval` hooks, so a request that a hook already dropped, skipped or challenged is not affected.

#### Allowing a protocol error

Call `AllowProtocolError(kind)` from a `pre_eval` hook to evaluate the request anyway. It applies to the current request and the current band only: to allow it in both bands, call it in both `inband` and `outofband` hooks.

```yaml
name: my/allow-large-forms
inband:
  pre_eval:
    - filter: req.URL.Path == "/admin/bulk-edit"
      apply:
        - AllowProtocolError(ProtocolErrorTooManyArgs)
```

- With `malformed_uri` allowed, the request is evaluated with a best-effort URL: the path and query string are split at the first `?`.
- With `too_many_args` allowed, the arguments over the limit are still not inspected: this is the behavior before 1.8.3. To inspect them, raise the limit instead.

`ProtocolErrors` lists the kinds found before evaluation, so a hook can act on them. It only ever holds `malformed_uri`: `too_many_args` is detected during evaluation, after `pre_eval`. Allow it unconditionally or based on other criteria (path, IP, …).

```yaml
pre_eval:
  - filter: '"malformed_uri" in ProtocolErrors && req.RemoteAddr == "10.0.0.5"'
    apply:
      - AllowProtocolError(ProtocolErrorMalformedURI)
```

#### Arguments limit

The WAF engine inspects at most `1000` arguments in the query string of a request, and at most `1000` in its body. Repeated keys count once per value (`a=1&a=2` is 2 arguments). To change this limit, call `SetArgumentsLimit(limit)` from an `on_load` hook. It applies to both bands, and the value must be a positive integer.

```yaml
on_load:
  - apply:
      - SetArgumentsLimit(5000)
```

### `req` object

The `pre_eval`, `on_match` and `post_eval` hooks have access to a `req` variable that represents the HTTP request that was forwarded to the appsec.

It's a Go [http.Request](https://pkg.go.dev/net/http#Request) object, so you can directly access all the details about the request.

For example:

- To get the requested URI: `req.URL.Path`
- To get the client IP: `req.RemoteAddr`
- To get the HTTP method: `req.Method`
- To get the FQDN: `req.Host`
