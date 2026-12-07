---
id: pprof
title: Pprof
sidebar_position: 5
---

CrowdSec exposes Go [pprof](https://pkg.go.dev/net/http/pprof) endpoints on `http://127.0.0.1:6092/debug/pprof/`. They show the live state of the process, which helps track down memory leaks, excessive CPU usage and similar issues.

pprof is enabled by default and listens on `127.0.0.1` only. It has its own listener, separate from the [Prometheus](/observability/prometheus.md) metrics. You can change it in the [`pprof` section](/configuration/crowdsec_configuration.md#pprof) of the configuration file:

```yaml title="/etc/crowdsec/config.yaml"
pprof:
  enabled: true
  listen_addr: 127.0.0.1
  listen_port: 6092
```

:::warning

The pprof endpoints have no authentication, and a CPU profile or trace keeps the process busy for as long as it runs. Keep `listen_addr` on a loopback address, or restrict access to the port.

:::

`cscli support dump` collects profiles from this listener. If pprof is disabled, the dump has no profiles.

:::info

Before CrowdSec 1.8.3, pprof was served on the Prometheus listener, at `http://127.0.0.1:6060/debug/pprof/`, and could not be disabled.

:::

Here are some common uses of these endpoints. You need `go` installed for the visualizations to work.

## Visualize goroutines

```bash
go tool pprof -http=:8081 http://127.0.0.1:6092/debug/pprof/goroutine
```

You can also open `http://127.0.0.1:6092/debug/pprof/goroutine?debug=1` to get the live state of all goroutines.

## Visualize memory usage

```bash
go tool pprof -http=:8081 http://127.0.0.1:6092/debug/pprof/heap
```

You can also open `http://127.0.0.1:6092/debug/pprof/heap?debug=1` to get live memory usage.

## Visualize CPU usage

```bash
go tool pprof -http=:8081 http://127.0.0.1:6092/debug/pprof/profile
```

For more advanced uses, see the [pprof docs](https://pkg.go.dev/net/http/pprof).
