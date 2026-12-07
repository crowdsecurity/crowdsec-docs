---
id: customization
title: "Bot Detection Customization & Recipes"
sidebar_label: "Customization & recipes"
description: "Ready-to-use appsec-config overlays for CrowdSec bot detection: challenge specific routes, tune scoring, and allow verified crawlers without editing hub files."
sidebar_position: 4
---

## Recipes

Every recipe on this page is a **complete overlay appsec-config** — a standalone file you drop next to the shipped configs, not an edit to them. Overlays merge field by field with the collection's config (hooks are appended, scalar options are overridden), so you keep the upstream files untouched and add a small file of your own that contributes only the hooks it needs. The merge mechanics are covered in [Where to set these values](configuration.md#where-to-set-these-values) and [AppSec configuration syntax](../configuration.md#configuration-file-format).

To deploy any recipe below:

1. **Save the file** to `/etc/crowdsec/appsec-configs/` — the filename is free, the `name:` inside is what identifies the config.
2. **Load it from your acquisition.** Add its `name:` to `appsec_configs:` in your AppSec datasource (typically `/etc/crowdsec/acquis.d/appsec.yaml`). A custom name in your own namespace is **not** matched by the `crowdsecurity/appsec-bot-*` wildcard from [Enable bot detection](enable.md#install-the-collection), so list it explicitly, before the wildcard:

   ```yaml
   source: appsec
   listen_addr: 127.0.0.1:7422
   appsec_configs:
     - crowdsecurity/appsec-default
     - mycorp/appsec-bot-challenge-checkout-only # your overlay, by name
     - crowdsecurity/appsec-bot-*
   labels:
     type: appsec
   ```

   Confirm the name CrowdSec sees with `cscli appsec-configs list`.
3. **Reload:** `sudo systemctl reload crowdsec`.

:::note Which block hooks go under
The challenge runs in the **in-band** phase, so bot-detection hooks live under an `inband:` block — `pre_eval`, `post_eval`, `on_challenge`, and `on_challenge_submit`. This matches the shipped `appsec-bot-challenge-scoring` config. Each phase exposes a different set of helpers (for example `SendChallenge()` is available in `post_eval` but not `pre_eval`; `SetChallengeDifficulty()` is not available in `on_challenge_submit`); see the [Hooks reference](hooks.md) for the per-hook helper tables.
:::

### Restrict the challenge to a specific path

By default the appsec-config shipped by the collection challenges every request except [known bots](hooks.md#known-bots) and well-known paths. To narrow the challenge to one section of your application, don't edit the default config: add a `pre_eval` hook that exempts every request **outside** the path you care about.

```yaml
# /etc/crowdsec/appsec-configs/mycorp-challenge-checkout-only.yaml
name: mycorp/appsec-bot-challenge-checkout-only
inband:
  pre_eval:
    - filter: '!(req.URL.Path startsWith "/checkout/")'
      apply:
        - ExemptFromChallenge("outside-checkout")
```

`ExemptFromChallenge(reason)` flags the request as exempt, so `SendChallenge()` becomes a no-op for it and no challenge is served. Because the exemption is additive, the shipped config stays untouched — only `/checkout/` is left to be challenged.

:::note
`ExemptFromChallenge(reason)` mints no cookie, so the exemption is re-evaluated on every request. To let a trusted client through for a whole session instead, use `GrantChallengeCookie(...)` — see [ExemptFromChallenge vs GrantChallengeCookie](hooks.md#exemptfromchallenge-vs-grantchallengecookie).
:::

### Restrict the challenge to specific paths on a given host (FQDN)

If a single AppSec component fronts several virtual hosts, you usually want the challenge on only part of the surface — say, only `/checkout` and `/cart`, and only on `foobar.com`. The Host the client targeted is available in every hook as `req.Host`, so add a `pre_eval` that exempts everything **outside** the `(host, path)` set you want to protect:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-challenge-foobar-surface.yaml
name: mycorp/appsec-bot-challenge-foobar-surface
inband:
  pre_eval:
    # Challenge only /checkout and /cart on foobar.com. Every other path, and
    # every other vhost behind this AppSec component, is exempted.
    - filter: '!(req.Host == "foobar.com" && (req.URL.Path startsWith "/checkout" || req.URL.Path startsWith "/cart"))'
      apply:
        - ExemptFromChallenge("outside-foobar-surface")
```

To protect different paths on different hosts, split the logic into one `pre_eval` block per host rather than a single large condition. Exemptions are additive and independent, so each block reads on its own and the order doesn't matter — whatever is left un-exempted is what gets challenged:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-challenge-protected-surface.yaml
name: mycorp/appsec-bot-challenge-protected-surface
inband:
  pre_eval:
    # Any host we don't explicitly protect below: never challenge.
    - filter: req.Host != "foobar.com" && req.Host != "api.foobar.com"
      apply:
        - ExemptFromChallenge("unprotected-host")

    # On foobar.com, challenge only the checkout funnel.
    - filter: req.Host == "foobar.com" && !(req.URL.Path startsWith "/checkout" || req.URL.Path startsWith "/cart")
      apply:
        - ExemptFromChallenge("foobar-outside-funnel")

    # On api.foobar.com, challenge only the login endpoint.
    - filter: req.Host == "api.foobar.com" && !(req.URL.Path startsWith "/v1/login")
      apply:
        - ExemptFromChallenge("api-outside-login")
```

Adding another protected host is then just another block, and you can widen the "unprotected hosts" guard to match.

The inverse — challenge everything **except** one host, e.g. a status page or a webhook vhost that will never solve JavaScript — is a single positive match:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-challenge-exempt-status-host.yaml
name: mycorp/appsec-bot-challenge-exempt-status-host
inband:
  pre_eval:
    - filter: req.Host == "status.foobar.com"
      apply:
        - ExemptFromChallenge("status-vhost")
```

:::note Matching hosts correctly
`req.Host` is the Host header as the client sent it. Two things to watch:

- **Ports.** Some proxies forward `foobar.com:443`. If yours does, either match with `req.Host startsWith "foobar.com"` or normalize the Host at the proxy.
- **Subdomains.** `==` matches one exact host. To cover a whole domain, combine an exact match with a suffix match: `req.Host == "foobar.com" || req.Host endsWith ".foobar.com"` — the leading dot stops it from also matching `notfoobar.com`.
:::

### Tune the challenge difficulty per route

The proof-of-work difficulty is `medium` by default. You can raise it for routes under active abuse, or lower it for latency-sensitive or mobile-heavy sections, by calling `SetChallengeDifficulty(level)` in `pre_eval` — the level you set is picked up when the shipped config issues the challenge later in the request. See [Challenge difficulty levels](hooks.md#challenge-difficulty-levels) for the available levels and their solve times.

```yaml
# /etc/crowdsec/appsec-configs/mycorp-challenge-difficulty.yaml
name: mycorp/appsec-bot-challenge-difficulty
inband:
  pre_eval:
    # Costly PoW on the login/auth surface, where credential-stuffing lives.
    - filter: req.URL.Path startsWith "/login" || req.URL.Path startsWith "/auth"
      apply:
        - SetChallengeDifficulty("high")
    # Cheap PoW on the mobile API, where clients are slower and latency hurts.
    - filter: req.URL.Path startsWith "/m/"
      apply:
        - SetChallengeDifficulty("low")
```

:::note
`SetChallengeDifficulty()` is available in `pre_eval`, `post_eval`, and `on_challenge`, but **not** in `on_challenge_submit` (by then the challenge has already been solved). To make an already-passed client redo a harder challenge, set the difficulty and call `SendChallenge()` from `on_challenge` — see [Re-challenge a returning client whose fingerprint looks off](#re-challenge-a-returning-client-whose-fingerprint-looks-off).
:::

### Brand the challenge page per host

To serve your own challenge page, and adapt its title or text to the host or language of each request, set `template_path` and call the page helpers in `pre_eval`:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-challenge-page.yaml
name: mycorp/appsec-bot-challenge-page
challenge:
  template_path: challenge/mycorp-page.html
inband:
  pre_eval:
    - filter: req.Host == "shop.example.com"
      apply:
        - SetChallengeTitle("Example Shop")
```

The page, the data it receives and the three helpers are described in [Custom challenge page](custom_page.md).

### Allowlist an internal probe by header

Useful for synthetic monitoring or internal health checks that don't run JavaScript. Which helper to use depends on whether the probe can carry a cookie. See [ExemptFromChallenge vs GrantChallengeCookie](hooks.md#exemptfromchallenge-vs-grantchallengecookie) for the full distinction.

**Session allow (cookie).** If the probe is a cookie-capable client that stores and re-sends `__crowdsec_challenge`, mint a session cookie so it's waved through for the whole window without re-checking the header each time:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-allow-probe-session.yaml
name: mycorp/appsec-bot-challenge-allow-probe-session
inband:
  pre_eval:
    - filter: req.Header.Get("X-Internal-Probe") == "my-shared-secret"
      apply:
        - GrantChallengeCookie("internal-probe", "24h")
```

**Per-request allow (no cookie).** If the probe can't hold a cookie — a plain `curl` health check, most uptime monitors — exempt the request itself instead. This mints no cookie, so the header is re-checked on every request:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-allow-probe-request.yaml
name: mycorp/appsec-bot-challenge-allow-probe-request
inband:
  pre_eval:
    - filter: req.Header.Get("X-Internal-Probe") == "my-shared-secret"
      apply:
        - ExemptFromChallenge("internal-probe")
```

:::warning
Both variants are purely technical examples and shouldn't be used as-is. If `my-shared-secret` ever leaks, anyone who learns it can present that header and bypass bot detection entirely. Prefer pairing the header check with a source-IP filter, e.g. `req.Header.Get("X-Internal-Probe") == "my-shared-secret" && req.RemoteAddr startsWith "10."`.
:::

### Allowlist by IPs

If the trusted client has a stable source IP or range, a native [CrowdSec allowlist](/local_api/allowlists.md) is simpler and safer than a shared-secret header: an allowlisted IP bypasses AppSec entirely, so it is never challenged and never issued a cookie. Allowlists are keyed on source IP/range and managed centrally at the LAPI (`cscli allowlists`), so reach for the hook recipes on this page only when the client can't be pinned to an IP.

### Authoring your own known-bot files

`MatchKnownBot()` matches a request against the bot-description files you name, under `<datadir>/legit_bots/` (typically `/var/lib/crowdsec/data/legit_bots/`). The shipped exclude-configs (see [Known bots it lets through](whats_included.md#known-bots-it-lets-through)) keep the built-in definitions up to date; to recognise a bot of your own, ship a custom appsec-config that both calls `MatchKnownBot(..., "legit_bots/mybot.json")` and declares that file in its `data:` section:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-known-bot.yaml
name: mycorp/appsec-bot-challenge-known-bot
inband:
  pre_eval:
    - filter: MatchKnownBot(req.RemoteAddr, req.UserAgent(), req.URL.Path, "legit_bots/mybot.json")
      apply:
        - ExemptFromChallenge("mybot")
data:
  - source_url: https://example.com/mybot.json
    dest_file: legit_bots/mybot.json
    type: bots
```

Each file is one or more newline-delimited JSON objects with these fields:

| Field        | Type        | Required | Meaning                                                                                                  |
| ------------ | ----------- | -------- | ------------------------------------------------------------------------------------------------------- |
| `name`       | string      | yes      | Identifier for the bot, used in logs.                                                                    |
| `user_agent` | string      | no       | Case-insensitive regex the request User-Agent must match.                                                |
| `paths`      | `[]string`  | no       | Regexes; the request path must match at least one if present.                                            |
| `ips`        | `[]string`  | no\*     | Exact source IPs (IPv4 or IPv6).                                                                         |
| `ranges`     | `[]string`  | no\*     | Source CIDR ranges.                                                                                      |
| `asns`       | `[]int`     | no\*     | Autonomous System numbers the source IP must belong to (e.g. `15169`, without the `AS` prefix). Available since 1.8.3. |
| `rdns`       | `[]string`  | no\*     | Regexes matched against the **forward-confirmed** reverse-DNS name of the source IP. Anchor them (e.g. `\\.googlebot\\.com$`) to avoid false positives. |

\* At least one of `ips`, `ranges`, `asns`, or `rdns` is required — a definition that only matches on `user_agent` is rejected at load time, since a User-Agent alone is trivial to spoof.

A request is recognised as a known bot when:

```
(user_agent matches  AND  at least one path matches)  AND  (exact IP  OR  CIDR range  OR  ASN  OR  FCrDNS)
```

`asns` relies on the `GeoLite2-ASN.mmdb` database in the data directory, installed by the [`crowdsecurity/geoip-enrich`](https://app.crowdsec.net/hub/author/crowdsecurity/configurations/geoip-enrich) enricher. Without it, `asns` never matches. An AS usually covers much more than one crawler: prefer `ranges` or `rdns` when the vendor publishes them, and keep `asns` for networks dedicated to the bot.

The helper is **fail-closed**: an unparseable address, a DNS failure, or an unknown file means "not a known bot", never an error, so the request falls through to the normal challenge.

Example file:

```json
{"name":"googlebot","user_agent":"googlebot","rdns":["(^|\\.)googlebot\\.com$","\\.google\\.com$"]}
{"name":"uptimerobot","user_agent":"uptimerobot","paths":["^/health(/|$)","^/status$"],"ranges":["69.162.124.224/28"],"ips":["216.144.250.150"]}
{"name":"internal-scanner","ips":["10.1.2.3","2001:db8::42"]}
{"name":"mycorp-crawler","user_agent":"mycorp-crawler","asns":[64512]}
```

The reverse-DNS confirmation used by `rdns` goes through the engine's DNS cache; see [`dns_cache`](/configuration/crowdsec_configuration.md#dns_cache) if you need to tune its TTL or size.

To check a definition without sending real traffic, use [`cscli bot match`](/cscli/cscli_bot_match.md). It runs the same matching against the `bots` files declared by your installed appsec-configs, or only by the ones you name, and tells you which definition matched and how:

```bash
$ sudo cscli bot match --ip 66.249.66.1 --user-agent "Googlebot/2.1" mycorp/appsec-bot-challenge-known-bot
66.249.66.1 matches bot 'googlebot' (rdns: crawl-66-249-66-1.googlebot.com) from legit_bots/mybot.json
```

Reverse DNS is resolved from the machine you run it on, so run it where CrowdSec runs.

### Block on a weak signal the default ignores

The collection scores weak signals but weights them low on purpose, so none can cross the threshold alone. `accept_language` is worth 15 points against a default threshold of 75. It fires when the `Accept-Language` header disagrees with the browser's `navigator.language`: legitimate for some multilingual or proxied setups, unusual for a normal browser. If your traffic makes it worth enforcing, reject on it directly:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-reject-accept-language.yaml
name: mycorp/appsec-bot-challenge-reject-accept-language
inband:
  on_challenge_submit:
    - filter: EvaluateMismatches().Has("accept_language")
      apply:
        - RejectSubmission("accept-language mismatch")
```

:::tip
Prefer `EvaluateMismatches().Has("...")` over the atomic helper for a signal that already has a reason key. The report is computed once per request and cached, so a second `.Has()` is free, and evaluating it bumps the per-signal Prometheus counters. Calling `fingerprint.AcceptLanguageMismatch(req)` directly runs the same check but skips that bookkeeping. Reason keys are also what `score_reasons` reports, so your rule and your alerts use the same names.
:::

:::warning
Weak signals are too specific to be part of default rules. Validate one against your real traffic before you enforce it: [dump the fingerprints](#dump-fingerprints-for-offline-analysis) it would have rejected, or start by alerting instead of rejecting.
:::

### Re-weight a signal for your traffic

Rejecting outright on a weak signal is blunt. Adding points to it is usually better, because the signal then only matters when it stacks with something else.

Load your config **after** `crowdsecurity/appsec-bot-challenge-scoring` and **before** the threshold config. Scores accumulate, so this adds to what the shipped engine already gave:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-reweight.yaml
name: mycorp/appsec-bot-challenge-reweight
inband:
  on_challenge_submit:
    # Our users are never on a VPN, so a UTC timezone is worth more than the
    # default 15 points. 15 + 45 = 60, still short of 75 on its own.
    - filter: EvaluateMismatches().Has("utc_timezone")
      apply:
        - AddRequestScore(45, "utc_timezone_mycorp")
    # Our mobile app sets its own UA, so ua_mobile is expected here. Cancel it.
    - filter: EvaluateMismatches().Has("ua_mobile")
      apply:
        - AddRequestScore(-15, "ua_mobile_expected")
```

Use a distinct reason string rather than reusing the shipped one, so the breakdown in `score_reasons` still tells you which config contributed what.

### Give an experimental signal a weight

If an [experimental signal](signals.md#experimental-and-scoring-signals) proves reliable on your traffic, give it a weight locally rather than waiting for it to be promoted upstream.

Find the signal's name in the `score_reasons` of the alerts it raised, then score it:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-promote-fonts.yaml
name: mycorp/appsec-bot-challenge-promote-fonts
inband:
  on_challenge_submit:
    # Our visitors all run corporate Windows desktops, so a missing Windows
    # font is decisive here.
    - filter: 'any(RequestScoreReasons(), # contains "os_font_missing_windows")'
      apply:
        - AddRequestScore(100, "os_font_missing_windows_mycorp")
```

Load this overlay before the threshold config, because `RejectSubmission` halts every later `on_challenge_submit` rule. Listing it ahead of the `crowdsecurity/appsec-bot-*` wildcard, as in [Recipes](#recipes), does that.

:::warning Re-check this after an upgrade
Once a signal is promoted upstream, your overlay adds to its new shipped weight. After `cscli hub upgrade`, if the signal appears under `detect` instead of `detect-experimental-*` in `score_reasons`, drop or reduce your overlay.
:::

### Cap or cancel a signal family

If a whole family misfires for your audience, neutralize its score category instead of naming each signal:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-cancel-fonts.yaml
name: mycorp/appsec-bot-challenge-cancel-fonts
inband:
  on_challenge_submit:
    # Our kiosks run a stripped font set, so the font family is noise for us.
    - filter: 'RequestScoreFor("detect-experimental-fonts") > 0'
      apply:
        - SetRequestScore(0, "detect-experimental-fonts")
    # Or cap it so it never decides on its own.
    - filter: 'RequestScoreFor("detect-experimental-headers") > 40'
      apply:
        - SetRequestScore(40, "detect-experimental-headers")
```

:::warning Load this one after the detection configs
`SetRequestScore` only replaces points already added, so this overlay must load after the detection configs and before the threshold config. Placed ahead of the `crowdsecurity/appsec-bot-*` wildcard, it does nothing. List the configs by name in `appsec_configs:`, in that order.
:::

[`SetRequestScore`](hooks.md#categories) keeps the reasons, so `score_reasons` still shows what fired.

### Score on something only you know

`AddRequestScore` takes any reason you like, so you can fold application knowledge into the same total the threshold reads:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-app-signals.yaml
name: mycorp/appsec-bot-challenge-app-signals
inband:
  on_challenge_submit:
    # Nobody reaches checkout without having browsed first, so a checkout hit
    # with no referer is suspicious enough to push a borderline client over.
    - filter: req.URL.Path startsWith "/checkout" && req.Header.Get("Referer") == ""
      apply:
        - AddRequestScore(30, "checkout_no_referer")
```

The reason shows up in the alert exactly like a built-in one, which keeps rejections explainable.

### Reject only when several soft signals stack up

A single soft signal is noisy; several firing at once on the same client is a much stronger tell. [`EvaluateMismatches()`](hooks.md#the-mismatchreport-object) aggregates every library signal **and** the custom mismatch checks into one severity-scored report, so you can require a threshold instead of trusting any one check. This rejects submissions carrying two or more distinct mismatch signals while a lone flaky check goes through:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-reject-stacked-mismatches.yaml
name: mycorp/appsec-bot-challenge-reject-stacked-mismatches
inband:
  on_challenge_submit:
    - filter: EvaluateMismatches().Count() >= 2
      apply:
        - RejectSubmission("multiple mismatch signals")
```

To weight by severity instead of raw count — e.g. reject on any single high-severity signal, but require the report to be non-trivial otherwise — branch on `.High()` / `.Medium()`:

```yaml
inband:
  on_challenge_submit:
    - filter: EvaluateMismatches().High() >= 1
      apply:
        - RejectSubmission("high-severity mismatch")
```

### Re-challenge a returning client whose fingerprint looks off

The two recipes above act at submission time. The `on_challenge` hook is the counterpart for clients that **already hold a valid cookie**: it runs on every subsequent request and still sees the decoded `fingerprint`, so it's where you re-verify a returning client. If the mismatch report now looks suspicious — a sign the cookie may have been lifted and replayed from a different client — force a fresh, harder challenge:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-rechallenge-on-mismatch.yaml
name: mycorp/appsec-bot-challenge-rechallenge-on-mismatch
inband:
  on_challenge:
    - filter: EvaluateMismatches().High() >= 1
      apply:
        - SetChallengeDifficulty("high")
        - SendChallenge()
```

The cookie records the difficulty the client solved: `medium` by default, or whatever `SetChallengeDifficulty()` set when the challenge was issued. `SendChallenge()` does not re-challenge a client whose cookie already covers the target: if the cookie's difficulty is greater than or equal to the target, it does nothing. Called alone on a returning client, it is a no-op.

In `on_challenge`, `SetChallengeDifficulty("high")` raises the target for this request only (it doesn't change the difficulty for other clients), and must run before `SendChallenge()`. A client whose cookie proved `medium` is then re-challenged with a costlier proof-of-work. Both helpers are available in `on_challenge` (but not in `on_challenge_submit`).

This has a limit: a client that already solved at `high` (for example on a route where you raised the difficulty with the [per-route recipe](#tune-the-challenge-difficulty-per-route)) is not re-challenged. `impossible` won't help either, since it's effectively a block. For that case, use `DropRequest()`, as in the next recipe.

### Block a returning client outright on a strong signal

When the signal is strong enough that you don't want to give the client another chance, block the request instead of re-challenging. `DropRequest(reason)` (available in `on_challenge`) blocks immediately using the config's default remediation:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-drop-automation.yaml
name: mycorp/appsec-bot-challenge-drop-automation
inband:
  on_challenge:
    - filter: fingerprint.HasAutomationSignal()
      apply:
        - DropRequest("automation signal on cookie-bearing client")
```

`fingerprint.HasAutomationSignal()` is true when a webdriver / Selenium / CDP / Playwright / bot-UA indicator was seen — see [Verdict and signal helpers](hooks.md#verdict-and-signal-helpers) for the full set of roll-ups you can branch on.

### Dump fingerprints for offline analysis

When you're tuning your own rules and want to see exactly what the challenge measured about a client, `DumpFingerprint(label)` writes the decoded fingerprint (plus request context) as a JSONL line to `<datadir>/fingerprint_dumps/crowdsec_fp_dump_<label>.jsonl`. No extra configuration is needed. For example, to capture everything the fast-bot-detection library flagged while still rejecting it:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-dump-suspected-automation.yaml
name: mycorp/appsec-bot-challenge-dump-suspected-automation
inband:
  on_challenge_submit:
    - filter: "fingerprint.IsBot()"
      apply:
        - DumpFingerprint("suspected-automation")
```

Load it before the threshold config: `RejectSubmission()` halts the remaining `on_challenge_submit` rules, so a dump placed after it never runs.

See [DumpFingerprint](hooks.md#dumpfingerprint) in the Hooks reference for the file format and behavior.

## Using the bot signal in appsec-configs and scenarios

The information the challenge collects about a client is not locked inside the bot-detection collection — it's surfaced as a regular CrowdSec event and made available to both appsec-config hooks and scenario expressions. That means you can react to a "this client is automation" verdict anywhere in your CrowdSec stack, not just inside the dedicated `on_challenge_submit` hook.

### From an appsec-config

Inside `on_challenge` and `on_challenge_submit` hooks, the in-flight challenge exposes a `fingerprint` object. The object exposes both high-level helpers such as `fingerprint.IsBot()` or `BotSignals()`, and the individual weak signals. See [Hooks reference](hooks.md#the-fingerprint-object) for the full list of properties.

Example — reject only clients with multiple, independent library signals so you don't punish a flaky headless screenshot bot for tripping a single check:

```yaml
# /etc/crowdsec/appsec-configs/mycorp-reject-multi-signal.yaml
name: mycorp/appsec-bot-challenge-reject-multi-signal
inband:
  on_challenge_submit:
    - filter: fingerprint.IsBot() && fingerprint.BotSignalCount() >= 2
      apply:
        - RejectSubmission("multiple bot signals")
```

### From a scenario

Every step of the challenge lifecycle (requested / submitted / failed / rejected / solved) emits a CrowdSec event with `source: crowdsec-appsec-challenge`, distinct from `crowdsec-appsec` events emitted by WAF rule matches. The most important fingerprint signals are also flattened into `evt.Parsed` so scenario `filter` expressions can match on them cheaply, and the full fingerprint object is available under `evt.Unmarshaled.fingerprint` for richer queries.

Flat fields exposed in `evt.Parsed`:

| Field                                  | Values                              | Meaning                                                                                                   |
| -------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `source`                               | `crowdsec-appsec-challenge`         | Distinguishes challenge events from WAF rule events.                                                      |
| `challenge_event`                      | `requested` / `submitted` / `failed` / `rejected` / `solved` | Which step of the lifecycle produced the event. `failed` is a crypto/PoW failure; `rejected` is an `on_challenge_submit` hook calling `RejectSubmission(reason)`. |
| `challenge_difficulty`                 | integer string                      | The PoW difficulty applied to this moment.                                                                |
| `challenge_fail_reason`                | string (on `failed` or `rejected`)  | On `failed`, the raw protocol error (`invalid HMAC`, `invalid proof-of-work`, …). On `rejected`, the operator-supplied reason from `RejectSubmission()`. |
| `challenge_flag_reason`                | string (on `solved`)                | The operator-supplied reason from `FlagSubmission()`, when the accepted submission was flagged.          |
| `fsid`                                 | string                              | Per-fingerprint identifier. Stable across the cookie's lifetime — useful for `groupby`.                   |
| `fingerprint_bot`                      | `"true"` / `"false"`                | Set when a fingerprint was attached to the event.                                                         |
| `fingerprint_allowlisted`              | `"true"` / `"false"`                | Whether this cookie was issued via `GrantChallengeCookie(...)` rather than a real submission.             |
| `fingerprint_allowlist_reason`         | string                              | The reason argument passed to `GrantChallengeCookie(...)` (only set when allowlisted).                    |
| `platform`                             | string                              | The platform the fingerprint reported (e.g. `Linux`, `Windows`), when a fingerprint was attached.         |
| `user_agent`                           | string                              | The client's User-Agent at the time of the event.                                                         |
| `request_score`                        | integer string                      | The total request score, when a scoring config ran.                                                       |
| `request_score_reasons`                | string                              | The per-signal breakdown, `cdp=100,utc_timezone=15`. Empty when no scoring config ran.                     |

This makes it straightforward to write your own scenarios on top of the built-in ones. Save the scenario to `/etc/crowdsec/scenarios/` and reload. For example, alerting on any client the challenge identified as automation:

```yaml
# /etc/crowdsec/scenarios/mycorp-appsec-bot-detected.yaml
type: leaky
name: mycorp/appsec-bot-detected
description: "Alert on a client the AppSec challenge identified as a bot"
filter: |
  evt.Parsed.source == "crowdsec-appsec-challenge" &&
  evt.Parsed.fingerprint_bot == "true"
groupby: evt.Meta.source_ip
capacity: 1
leakspeed: 1m
labels:
  type: appsec
  service: bot-detection
```

Or, more targeted, alerting on repeat offenders that fail submission for the same automation reason:

```yaml
# /etc/crowdsec/scenarios/mycorp-appsec-automation-repeat.yaml
type: leaky
name: mycorp/appsec-automation-repeat
description: "Repeated challenge rejections on a decisive automation signal from one IP"
filter: |
  evt.Parsed.source == "crowdsec-appsec-challenge" &&
  evt.Parsed.challenge_event == "rejected" &&
  evt.Parsed.request_score_reasons contains "cdp="
groupby: evt.Meta.source_ip
capacity: 5
leakspeed: 10m
labels:
  type: appsec
  service: bot-detection
```

For deeper queries that the flat fields don't cover, `evt.Unmarshaled.fingerprint` exposes the same helper methods as the in-hook `fingerprint` object:

```yaml
filter: |
  evt.Parsed.source == "crowdsec-appsec-challenge" &&
  evt.Unmarshaled.fingerprint.HasAutomationSignal()
```
