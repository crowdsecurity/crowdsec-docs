---
id: protocol
title: WAF / Bouncer Communication Protocol
description: "HTTP protocol reference for talking to the CrowdSec WAF: required headers, request forwarding and response codes, for building your own remediation component."
sidebar_position: 5
---

:::warning

This section is only relevant if you want to add support for the CrowdSec application security component in your own remediation component or directly at the application level.

:::

:::tip

This page describes v1 of the protocol. [Protocol v2](protocol_v2.md) sends the request in a binary envelope, which gives the WAF a more accurate view of it. New remediation components should implement both: v2, and v1 for the engines that don't support it.

:::

## Introduction

To interact with the CrowdSec application security component, a protocol must be followed.

The application security component expects some headers to be present in the HTTP request (in addition to the original HTTP headers and body) and according to the result, the application security component will respond differently.

This documentation can be useful in case you want to write your own remediation component that interacts with the CrowdSec application security component, or if you want to improve your existing one.

## HTTP Headers

To work with the CrowdSec application security component, some HTTP headers are required, in addition to the other HTTP headers and the body of the original request.

| Header Name                      | Description                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `X-Crowdsec-Appsec-Ip`           | The Real IP address of the original HTTP request                                      |
| `X-Crowdsec-Appsec-Uri`          | The URI of the original HTTP request                                                  |
| `X-Crowdsec-Appsec-Host`         | The Host of the original HTTP request                                                 |
| `X-Crowdsec-Appsec-Verb`         | The Method of the original HTTP request                                               |
| `X-Crowdsec-Appsec-Api-Key`      | The API Key to communicate with the CrowdSec application security component           |
| `X-Crowdsec-Appsec-User-Agent`   | The User-Agent of the original HTTP request                                           |
| `X-Crowdsec-Appsec-Http-Version` | The HTTP version used by the original HTTP request (in integer form `10`, `11`, ...) |

:::note

All requests forwarded by the remediation component must be sent via a `GET` request. However, if the HTTP request contains a body, a `POST` request must be sent to the Application Security Component.

:::

### Example

For this example:

- A `POST` HTTP request has been made by the IP `192.168.1.1` to a website on `example.com`.
- The Application Security Component listens on `http://localhost:4241/`.

<details>
<summary>Original HTTP Request</summary>

```
POST /login HTTP/1.1
Host: example.com
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:68.0) Gecko/20100101 Firefox/68.0
Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8
Accept-Language: en-US,en;q=0.5
Accept-Encoding: gzip, deflate
Content-Type: application/x-www-form-urlencoded
Content-Length: 73
Connection: keep-alive
Upgrade-Insecure-Requests: 1

username=admin' OR '1'='1' -- &password=password

```

</details>

<details>
<summary>HTTP Request sent to the application security component</summary>

```
POST / HTTP/1.1
Host: localhost:4241
X-Crowdsec-Appsec-ip: 192.168.1.1
X-Crowdsec-Appsec-Uri: /login
X-Crowdsec-Appsec-Host: example.com
X-Crowdsec-Appsec-Verb: POST
X-Crowdsec-Appsec-Api-Key: <API_KEY>
X-Crowdsec-Appsec-User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:68.0) Gecko/20100101 Firefox/68.0
User-Agent: lua-resty-http/0.17.1 (Lua) ngx_lua/10026
Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8
Accept-Language: en-US,en;q=0.5
Accept-Encoding: gzip, deflate
Content-Type: application/x-www-form-urlencoded
Content-Length: 73
Connection: keep-alive
Upgrade-Insecure-Requests: 1

username=admin' OR '1'='1' -- &password=password

```

</details>

## Response Code

According to the result of the processing of the HTTP request, the application security component will respond with a different HTTP code and body.

| HTTP Code | Description                                                                                                                                             | Body                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `200`     | The HTTP request is allowed                                                                                                                             | `{"action" : "allow"}`                                                                   |
| `403`     | The HTTP request triggered one or more application security component rules                                                                             | `{"action" : "ban", "http_status": 403}`, `{"action" : "captcha", "http_status": 403}` or `{"action" : "challenge", ...}` |
| `500`     | An error occurred in the application security component. The remediation component must support a `APPSEC_FAILURE_ACTION` parameter to handle this case | `null`                                                                                   |
| `401`     | The remediation component is not authenticated. It must use the same API Key that was generated to pull the local API request                           | `null`                                                                                   |

In case of a `403` response, the body will contain the action to take and the HTTP status code to return to the client.

Engines that support [protocol v2](protocol_v2.md) add an `X-Crowdsec-Appsec-Capabilities` header to the `200` and `403` responses. It can be ignored by components that only support v1.

## Bot detection

When [bot detection](bot_detection/intro.md) is enabled, the application security component can also answer a `403` with `{"action": "challenge"}`. Unlike `ban` and `captcha`, that envelope carries a complete response — body, headers and cookies — that the remediation component relays to the browser, and the exchange continues over a set of internal URLs the component must forward.

See the [challenge protocol](bot_detection/challenge_protocol.md) for the full contract.
