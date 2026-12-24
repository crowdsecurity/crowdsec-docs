---
id: protocol_v2
title: WAF / Bouncer Communication Protocol v2 (CSA/1)
sidebar_label: "Communication Protocol v2"
description: "Reference for the CSA/1 envelope, the binary format remediation components use to forward HTTP requests to the CrowdSec WAF: discovery, encoding, limits and errors."
sidebar_position: 6
---

:::warning

This page is only relevant if you write or maintain a remediation component (bouncer) that forwards requests to the CrowdSec WAF.

:::

In the [v1 protocol](protocol.md), the bouncer replays the client request as an HTTP request, with metadata in `X-Crowdsec-Appsec-*` headers. In v2, it encodes the client request in a binary envelope, **CSA/1**, and sends it as the body of a `POST`. [Verdicts](#verdicts) are the same in both versions.

With v2:

- the WAF sees the headers as the client sent them: order, case, duplicates, `Content-Length` and `Transfer-Encoding`, and names or values that an HTTP server would reject;
- client headers can't be confused with the metadata set by the bouncer;
- a body that was only partly received is never inspected as if it were complete.

Both versions can be used at the same time on the same engine. A bouncer finds out whether the engine supports v2 with [capability discovery](#capability-discovery), and must keep v1 support for the engines that don't.

## Conventions

- MUST, MUST NOT, SHOULD and MAY are used as in [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119).
- **Bouncer**: the remediation component that receives the client request and sends the envelope.
- **Engine**: the CrowdSec [AppSec datasource](/log_processor/data_sources/appsec.md) that receives the envelope.
- `<path>`: the [`path`](/log_processor/data_sources/appsec.md#path) configured in the engine, without its trailing `/`. With `/`, the endpoints are `/_csa` and `/_capabilities`. With `/appsec` or `/appsec/`, they are `/appsec/_csa` and `/appsec/_capabilities`.
- Integers are unsigned and big-endian: `u8`, `u16`, `u32`, `u64`.
- Lengths are in bytes.
- Names and values are raw bytes, without encoding or terminator. They can hold any byte, including NUL.

## Overview

1. At startup, the bouncer sends `GET <path>/_capabilities` and picks a request format.
2. For each client request, it receives the client body, up to the engine's `max_body_size`.
3. It sends one envelope with `POST <path>/_csa`.
4. It reads the verdict and applies it.

| Endpoint                   | Method | Purpose                                    |
| -------------------------- | ------ | ------------------------------------------ |
| `<path>/_capabilities`     | `GET`  | [Capability discovery](#capability-discovery) |
| `<path>/_csa`              | `POST` | Inspect a request sent as a CSA/1 envelope |
| The configured `path`      |        | Inspect a request sent with the [v1 protocol](protocol.md) |

All of them require the bouncer's API key in the `X-Crowdsec-Appsec-Api-Key` header.

## Capability discovery

```
GET <path>/_capabilities HTTP/1.1
Host: localhost:7422
X-Crowdsec-Appsec-Api-Key: <API_KEY>
Accept: application/vnd.crowdsec.appsec.capabilities+json
```

The engine answers with a `200`, `Content-Type: application/vnd.crowdsec.appsec.capabilities+json`, an `ETag`, and this document:

```json
{
  "request_formats": ["csa/1", "http/1"],
  "response_formats": ["json/1"],
  "limits": {
    "max_body_size": 10485760,
    "body_size_exceeded_action": "drop",
    "max_header_count": 512,
    "max_header_bytes": 1048576,
    "max_body_frame": 1048576,
    "read_timeout_ms": 1000,
    "max_read_time_ms": 30000
  },
  "ttl": 300,
  "engine": { "name": "my-appsec", "version": "v1.8.3" }
}
```

| Field                              | Description                                                                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `request_formats`                  | Formats the engine accepts, most preferred first. `csa/1` is described on this page, `http/1` is the [v1 protocol](protocol.md).           |
| `response_formats`                 | Formats of the verdicts. Only `json/1` exists.                                                                                           |
| `limits.max_body_size`             | Number of body bytes the engine keeps. See [Large bodies](#large-bodies).                                                                |
| `limits.body_size_exceeded_action` | What the engine does with a larger body: `drop`, `partial` or `allow`. See [Request body size handling](hooks.md#request-body-size-handling). |
| `limits.max_header_count`          | Maximum number of `HEADER` frames.                                                                                                       |
| `limits.max_header_bytes`          | Maximum sum of the `HEADER` frame lengths.                                                                                               |
| `limits.max_body_frame`            | Maximum length of one `BODY` frame.                                                                                                      |
| `limits.read_timeout_ms`           | Maximum time the engine waits without receiving any byte of the envelope. `0` means no limit.                                            |
| `limits.max_read_time_ms`          | Maximum time to send a whole envelope.                                                                                                   |
| `ttl`                              | How long the bouncer may cache the document, in seconds.                                                                                 |
| `engine`                           | Name and version of the engine, for the bouncer's logs. Bouncers MUST NOT change behavior based on the version.                            |

Bouncers MUST ignore the fields they don't know.

### Selecting a format

| Answer                                                              | What the bouncer does                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `200` with a valid document                                         | Use the first format of its own preference order listed in `request_formats`.  |
| `401`                                                               | Log a configuration error (wrong API key) and use v1.                          |
| Connection error or timeout                                         | Keep the current format, or v1 if there is none, and retry later.              |
| Anything else: other status, wrong `Content-Type`, invalid JSON, no common format | Use v1.                                                          |

:::note

Don't rely on a `404` to detect an engine without v2 support: with the default `path: /`, it answers with a `500`.

:::

### Staying in sync

- The bouncer fetches the capabilities at startup, then when `ttl` expires.
- Each verdict, in v1 and v2, has an `X-Crowdsec-Appsec-Capabilities` header. Its value is the `ETag` of the capabilities, including the double quotes. When it differs from the last `ETag` seen, the bouncer fetches the capabilities again. This is how it notices a new configuration or an upgrade before `ttl` expires.
- When `<path>/_csa` answers with a `404`, a `415` or a `5xx`, the bouncer also fetches them again: the engine may have been downgraded. A `415` already has the capabilities as its body.
- The bouncer MUST limit how often it does so, for example to once every 10 seconds. Behind a load balancer, engines with different versions or configurations return different values.

The `ETag` doesn't depend on `engine.name`, so identical engines share it.

## Sending an envelope

```
POST <path>/_csa HTTP/1.1
Host: localhost:7422
X-Crowdsec-Appsec-Api-Key: <API_KEY>
Transfer-Encoding: chunked

<envelope>
```

- The body is exactly one envelope. It MAY be sent with `Content-Length` or `Transfer-Encoding: chunked`.
- `X-Crowdsec-Appsec-Api-Key` is the only `X-Crowdsec-Appsec-*` header. The engine ignores the others.
- The bouncer MUST NOT copy client headers to this HTTP request. They go in the envelope.
- **Client body first**: the bouncer MUST NOT start sending the envelope before it has received the whole client body, or the [prefix](#large-bodies) it will send. Otherwise a slow client makes the engine time out, and gets blocked.
- The bouncer sends the whole envelope, then reads the response. If a write fails, it MUST still try to read a response, and use it if there is one.
- Bouncers SHOULD reuse connections (keep-alive).

## Envelope format

An envelope is a 4-byte preamble, followed by frames:

```
envelope = preamble META *HEADER HEADERS_END *BODY BODY_END
preamble = 0x43 0x53 0x41 0x01      ; "CSA", then the envelope version
frame    = type u8 | flags u8 | length u32 | payload [length]
```

| Type   | Name                          | Payload                          | Occurrences |
| ------ | ----------------------------- | -------------------------------- | ----------- |
| `0x01` | [`META`](#meta)               | Metadata of the request          | 1, first    |
| `0x02` | [`HEADER`](#header)           | One header of the client request | 0 or more   |
| `0x03` | `HEADERS_END`                 | Empty                            | 1           |
| `0x04` | [`BODY`](#body-and-body_end)  | A chunk of the client body       | 0 or more   |
| `0x05` | [`BODY_END`](#body-and-body_end) | Status and size of the body   | 1, last     |

The bouncer MUST set `flags` to `0x80` (`CRITICAL`) on all these frames. The other bits are reserved and MUST be 0.

Nothing can follow `BODY_END`. A request without a body still needs `HEADERS_END` and `BODY_END`.

<details>
<summary>Unknown frames and extensions</summary>

The engine skips a frame of unknown type when `CRITICAL` is not set, and rejects the envelope when it is. Later versions can use this to add optional frames, anywhere between `META` and `BODY_END`.

Types `0xE0` to `0xFF` are for experiments and MUST NOT be `CRITICAL`. The other undefined types are reserved.

</details>

### META

The payload is a list of fields that fills the frame exactly. Their order doesn't matter, and a key can't be repeated.

```
field = key u8 | length u16 | value [length]
```

| Key    | Name             | Required | Value                                                                                                                                                         |
| ------ | ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0x01` | `method`         | yes      | Method, as received.                                                                                                                                          |
| `0x02` | `target`         | yes      | Request target as received, neither decoded nor normalized: `/a?b=c`, `http://host/a`, `host:443` or `*`. For HTTP/2 and HTTP/3, the `:path` pseudo-header.      |
| `0x03` | `protocol`       | yes      | `HTTP/1.0`, `HTTP/1.1`, `HTTP/2` or `HTTP/3`.                                                                                                                 |
| `0x04` | `client_ip`      | yes      | IP of the client as text, after the bouncer has resolved the real IP. IPv4 or IPv6, without brackets, port or zone.                                           |
| `0x05` | `client_port`    | no       | `u16`                                                                                                                                                         |
| `0x06` | `authority`      | no       | Host requested by the client: `Host` for HTTP/1.x, `:authority` for HTTP/2 and HTTP/3. SHOULD be sent when known.                                               |
| `0x07` | `transaction_id` | no       | Identifier of the request, 1 to 128 bytes. The engine generates a UUID when it's missing.                                                                     |
| `0x08` | `flags`          | no       | `u8`, see below.                                                                                                                                              |
| `0x09` | `tls_sni`        | no       | SNI sent by the client.                                                                                                                                       |

The engine ignores unknown keys.

| Flag   | Name                 | Set it when                                                                                                                             |
| ------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `0x01` | `HEADERS_REBUILT`    | The order or case of the headers is not the client's, for example because the platform only gives access to a parsed map.               |
| `0x02` | `TLS`                | The client connection uses TLS.                                                                                                         |
| `0x04` | `HEADERS_INCOMPLETE` | The bouncer received headers that it can't send, for example a line without `:`, or because the platform caps the number of headers. |

If a value doesn't fit in its field, for example a target over 65535 bytes, the bouncer MUST block the request itself. It MUST NOT truncate or omit the value, or skip the inspection.

### HEADER

```
name_length u16 | name [name_length] | value [length - 2 - name_length]
```

- One frame per header, in the order the client sent them. Repeated headers are sent as repeated frames, never joined.
- The name keeps its case, and can't be empty. Leading and trailing spaces and tabs are removed from the value. Nothing else is changed, validated or filtered.
- `Host`, `Content-Length` and `Transfer-Encoding` MUST be sent as the client sent them.
- HTTP/2 and HTTP/3 pseudo-headers (`:method`, `:path`, ...) MUST NOT be sent: they go in `META`.
- Headers added by the proxy, such as `X-Forwarded-For`, SHOULD NOT be sent.
- When some headers can't be sent, the bouncer sends all the others and sets `HEADERS_INCOMPLETE`. Going over a [limit](#limits) is not a reason to do so: the bouncer MUST send the headers anyway, and the engine blocks the request.

### BODY and BODY_END

The payload of a `BODY` frame is the next chunk of the client body. `Transfer-Encoding` is removed (the body is de-chunked), but `Content-Encoding` is kept: a gzip body stays compressed. Chunks can be split anywhere.

The payload of `BODY_END` is always 9 bytes:

```
status u8 | total_length u64
```

| Status | Name        | Meaning                                                                | `total_length`                                                            |
| ------ | ----------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `0x00` | `COMPLETE`  | The whole client body was sent.                                        | MUST be the sum of the `BODY` payload lengths. `0` without a body.        |
| `0x01` | `TRUNCATED` | The client body is larger than `max_body_size`, and only a prefix was sent. | Size of the client body, or `0xFFFFFFFFFFFFFFFF` when it's unknown. |

#### Large bodies

When the client body is larger than `limits.max_body_size`, the bouncer MUST send exactly the first `max_body_size` bytes, with the status `TRUNCATED`. If `body_size_exceeded_action` is `allow`, it MAY send no body bytes, also with `TRUNCATED`.

The bouncer doesn't have to buffer the rest of the upload: it can leave it unread until it gets the verdict, then stream it to the origin.

## Verdicts

The response is the same as in [v1](protocol.md#response-code), including the [`challenge` action](bot_detection/challenge_protocol.md):

```json
{ "action": "ban", "http_status": 403 }
```

The body is always JSON, but its `Content-Type` is `text/plain`, as in v1: don't use it to validate the response.

| HTTP code | Meaning                                                  | What the bouncer does                                                                                     |
| --------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `200`     | The request is allowed                                   | Let it through                                                                                            |
| `403`     | The request is blocked                                   | Apply `action`                                                                                            |
| `401`     | Wrong API key                                            | Apply its failure action (`APPSEC_FAILURE_ACTION`)                                                         |
| `415`     | The engine doesn't support this version of the envelope  | Apply its failure action, and [select another format](#staying-in-sync) for the next requests             |
| `404`, `5xx` | The engine doesn't support v2, or an error occurred    | Apply its failure action, and [fetch the capabilities again](#staying-in-sync)                            |

`200` and `403` are the defaults of `passed_http_code` and `blocked_http_code` in the [AppSec configuration](configuration.md).

### Malformed envelopes

The engine can't trust an envelope that breaks the format, goes over a [limit](#limits) or is not received in time. It **blocks the request**: the response is a normal verdict, always with the action `ban`, even if `default_remediation` is `allow` or if the client IP is in an allowlist. It's never an error status, as bouncers usually let requests through on errors.

:::warning

A bug in the encoder blocks the traffic. While developing a bouncer, watch the engine's logs and the `cs_appsec_malformed_envelopes_total` [metric](/observability/prometheus.md): both give the reason.

:::

| `reason`                 | Cause                                                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `bad_magic`              | The body doesn't start with `CSA`.                                                                                     |
| `unexpected_eof`         | The body ends before the end of the envelope.                                                                          |
| `timeout`                | The envelope was not received in time.                                                                                 |
| `read_error`             | The connection failed.                                                                                                 |
| `frame_order`            | A frame is repeated or misplaced.                                                                                      |
| `frame_flags`            | A frame defined on this page doesn't have the `CRITICAL` flag.                                                         |
| `unknown_critical_frame` | The type of a `CRITICAL` frame is unknown.                                                                             |
| `frame_too_large`        | The length of a frame is over its limit.                                                                               |
| `too_many_headers`       | There are more than `max_header_count` headers.                                                                        |
| `headers_too_large`      | The headers are over `max_header_bytes`.                                                                               |
| `invalid_meta`           | A `META` field is missing, repeated, overruns the frame, or has an invalid value (`client_ip`, `client_port`, `transaction_id`, `flags`). |
| `invalid_header`         | The name of a header is empty or overruns the frame.                                                                   |
| `invalid_end_frame`      | `HEADERS_END` is not empty, `BODY_END` is not 9 bytes, or its status is unknown.                                       |
| `body_size_mismatch`     | `total_length` doesn't match the body bytes received.                                                                  |
| `trailing_data`          | There is data after `BODY_END`.                                                                                        |

## Limits

| Limit                             | Value                                                                                                      | Capability         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------ |
| Length of `META`                  | 64 KiB                                                                                                     |                    |
| Length of a `HEADER`              | 64 KiB                                                                                                     |                    |
| Number of `HEADER` frames         | 512                                                                                                        | `max_header_count` |
| Sum of the `HEADER` lengths       | 1 MiB                                                                                                      | `max_header_bytes` |
| Length of a `BODY`                | 1 MiB                                                                                                      | `max_body_frame`   |
| Length of an unknown frame        | 64 KiB                                                                                                     |                    |
| Time without receiving any byte   | [`body_read_timeout`](/log_processor/data_sources/appsec.md#body_read_timeout), 1s by default              | `read_timeout_ms`  |
| Time to receive the whole envelope | 30s                                                                                                       | `max_read_time_ms` |

Lengths are those of the payload, without the 6 bytes of the frame header. The body itself has no maximum size here: past `max_body_size`, `body_size_exceeded_action` applies.

## Example

`192.0.2.10:51234` sends this request:

```http
POST /login?next=%2F HTTP/1.1
Host: example.com
Content-Type: application/x-www-form-urlencoded
Content-Length: 13

user=a&pass=b
```

The bouncer sends this 218-byte envelope:

```
; preamble
0000  43 53 41 01                                      CSA.
; META: method, target, protocol, client_ip, client_port, authority
0004  01 80 00 00 00 44 01 00 04 50 4f 53 54 02 00 0f  .....D...POST...
0014  2f 6c 6f 67 69 6e 3f 6e 65 78 74 3d 25 32 46 03  /login?next=%2F.
0024  00 08 48 54 54 50 2f 31 2e 31 04 00 0a 31 39 32  ..HTTP/1.1...192
0034  2e 30 2e 32 2e 31 30 05 00 02 c8 22 06 00 0b 65  .0.2.10...."...e
0044  78 61 6d 70 6c 65 2e 63 6f 6d                    xample.com
; HEADER Host
004e  02 80 00 00 00 11 00 04 48 6f 73 74 65 78 61 6d  ........Hostexam
005e  70 6c 65 2e 63 6f 6d                             ple.com
; HEADER Content-Type
0065  02 80 00 00 00 2f 00 0c 43 6f 6e 74 65 6e 74 2d  ...../..Content-
0075  54 79 70 65 61 70 70 6c 69 63 61 74 69 6f 6e 2f  Typeapplication/
0085  78 2d 77 77 77 2d 66 6f 72 6d 2d 75 72 6c 65 6e  x-www-form-urlen
0095  63 6f 64 65 64                                   coded
; HEADER Content-Length
009a  02 80 00 00 00 12 00 0e 43 6f 6e 74 65 6e 74 2d  ........Content-
00aa  4c 65 6e 67 74 68 31 33                          Length13
; HEADERS_END
00b2  03 80 00 00 00 00                                ......
; BODY
00b8  04 80 00 00 00 0d 75 73 65 72 3d 61 26 70 61 73  ......user=a&pas
00c8  73 3d 62                                         s=b
; BODY_END: COMPLETE, 13 bytes
00cb  05 80 00 00 00 09 00 00 00 00 00 00 00 00 0d     ...............
```

### Reference encoder

This Python script builds the envelope above. Use it to check the output of your own encoder, or to send test requests to an engine.

```python title="csa.py"
import struct
import sys

METHOD, TARGET, PROTOCOL, CLIENT_IP, CLIENT_PORT, AUTHORITY = range(1, 7)
COMPLETE, TRUNCATED = 0, 1


def frame(frame_type, payload=b""):
    return struct.pack(">BBI", frame_type, 0x80, len(payload)) + payload


def encode(meta, headers, body=b"", status=COMPLETE, total=None, chunk=65536):
    out = [b"CSA\x01"]
    out.append(frame(1, b"".join(struct.pack(">BH", k, len(v)) + v for k, v in meta)))
    for name, value in headers:
        out.append(frame(2, struct.pack(">H", len(name)) + name + value))
    out.append(frame(3))
    for i in range(0, len(body), chunk):
        out.append(frame(4, body[i : i + chunk]))
    out.append(frame(5, struct.pack(">BQ", status, len(body) if total is None else total)))
    return b"".join(out)


sys.stdout.buffer.write(
    encode(
        meta=[
            (METHOD, b"POST"),
            (TARGET, b"/login?next=%2F"),
            (PROTOCOL, b"HTTP/1.1"),
            (CLIENT_IP, b"192.0.2.10"),
            (CLIENT_PORT, struct.pack(">H", 51234)),
            (AUTHORITY, b"example.com"),
        ],
        headers=[
            (b"Host", b"example.com"),
            (b"Content-Type", b"application/x-www-form-urlencoded"),
            (b"Content-Length", b"13"),
        ],
        body=b"user=a&pass=b",
    )
)
```

```console
$ python3 csa.py | curl -i -H "X-Crowdsec-Appsec-Api-Key: <API_KEY>" --data-binary @- http://127.0.0.1:7422/_csa
HTTP/1.1 200 OK
X-Crowdsec-Appsec-Capabilities: "<etag>"

{"action":"allow","http_status":200}
```

## Security considerations

- The engine trusts the bouncer for `client_ip`. The API key authenticates the bouncer, not the client. Use TLS or a unix socket when they are not on the same trusted network.
- The format depends only on the path, never on a header. Bouncers MUST NOT let a client choose the path or the headers of the request sent to the engine.
- A header left out with `HEADERS_INCOMPLETE` is not inspected. The engine logs these requests and counts them in `cs_appsec_incomplete_headers_total`, but doesn't block them. Operators can do it with a [`pre_eval` hook](hooks.md#incomplete-headers).
- Upgrade the engines before the bouncers, in particular with several engines behind a load balancer.

## See also

- [Protocol v1](protocol.md)
- [Bot detection challenge protocol](bot_detection/challenge_protocol.md)
- [Specifications for remediation components](/contributing/specs/bouncer_appsec_specs.mdx)
