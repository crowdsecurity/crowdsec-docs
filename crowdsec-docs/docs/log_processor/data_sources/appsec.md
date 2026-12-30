---
id: appsec
title: Application Security Component
---


This module allows you to enable the `Application Security Component` as a data source.

More detailed documentation is available in the [AppSec documentation](/appsec/intro.md).

A quickstart tutorial is available for [Nginx/OpenResty](/appsec/quickstart/nginxopenresty.mdx) and [Traefik](/appsec/quickstart/traefik.mdx).

## Configuration example

To start an Application Security Component on port 7422, listening on 127.0.0.1, using the `crowdsecurity/appsec-default` configuration:

```yaml
source: appsec
listen_addr: 127.0.0.1:7422
path: /
appsec_configs:
  - crowdsecurity/appsec-default
labels:
  type: appsec
```

## Parameters

### `listen_addr`

The address and port to listen on.
Defaults to `127.0.0.1:7422`.

### `path`

The path the Application Security Component will respond to.
Defaults to `/`.

Remediation components that support [protocol v2](/appsec/protocol_v2.md) also use `_capabilities` and `_csa` under this path. If a reverse proxy sits in front of the component, it must let them through.

### `appsec_configs`

The list of appsec-configs to use (as seen in `cscli appsec-configs list`).

An entry can also be a glob pattern (`*` and `?`), which is expanded to all the *installed* appsec-configs matching it, for example `crowdsecurity/appsec-bot-challenge-exclude-*`. A pattern matching no installed appsec-config is an error.

### `appsec_config`

**Deprecated**, use [`appsec_configs`](#appsec_configs)

### `appsec_config_path`

**Deprecated**, use [`appsec_configs`](#appsec_configs)

### `routines`

Number of routines to use to process the requests. Defaults to 1.

Each routine is a pair of workers: one evaluates the in-band rules and answers the remediation component, the other evaluates the out-of-band rules. Out-of-band work never delays the response or the next in-band request.

Requests waiting for out-of-band evaluation go through a queue shared by all routines, holding up to 64 requests per routine. When it is full, new requests skip out-of-band evaluation: they are still answered in-band, but out-of-band rules and hooks don't run for them. Skipped requests are counted in the `cs_appsec_outofband_dropped_total` [metric](/observability/prometheus.md) and summarized in a warning at most once a minute. If you see drops, raise `routines` or reduce the out-of-band rule set.

### `auth_cache_duration`

How long to cache the auth token for. Accepts values supported by [time.ParseDuration](https://pkg.go.dev/time#ParseDuration).
Defaults to 1m.

### `auth_timeout`

How long to wait for the local API to validate the API key of a remediation component. Accepts value supported by [time.ParseDuration](https://pkg.go.dev/time#ParseDuration).
Set to `0` to disable the timeout.
Increase it if your local API is not on the same machine or is a few network hops away.
Defaults to 200ms.

### `body_read_timeout`

How long to wait for the remediation component to finish sending the request body before giving up and processing whatever was received. Accepts value supported by [time.ParseDuration](https://pkg.go.dev/time#ParseDuration).
Set to `0` to disable the timeout.
Defaults to 1s.

With [protocol v2](/appsec/protocol_v2.md), this is how long to wait without receiving any data. When it expires, the request is blocked instead of being inspected partially. Receiving a request can't take more than 30s in total, even when this timeout is disabled.

### `cert_file`

Path to the cert file to allow HTTPS communication between the remediation component and the appsec component.

### `key_file`

Path to the key file to allow HTTPS communication between the remediation component and the appsec component.

## DSN and command-line

This module does not support acquisition from the command line.
