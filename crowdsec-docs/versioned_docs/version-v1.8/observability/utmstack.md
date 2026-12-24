---
id: utmstack
title: UTMStack (SIEM)
sidebar_position: 7
---

[UTMStack](https://utmstack.com) is an open source SIEM and XDR platform ([AGPL-3.0](https://github.com/utmstack/UTMStack)). It offers a free Community edition and can be self-hosted on Ubuntu 24.04 or Red Hat compatible Linux, or used as UTMStack Cloud.

UTMStack can collect the logs of the CrowdSec Security Engine and of the [Firewall Remediation Component](/u/bouncers/firewall) from the Linux journal through the UTMStack Linux agent. Events are parsed into fields, enriched with threat intelligence and correlated with the rest of the data collected by UTMStack.

## Setup

1. Install the [UTMStack Linux agent](https://docs.utmstack.com/integrations/agents/linux-agent) on the host running CrowdSec.
2. In UTMStack, open **Integrations**, search for **CrowdSec** and follow the step-by-step guide on the integration card.

## Resources

- UTMStack documentation: https://docs.utmstack.com
- UTMStack source code: https://github.com/utmstack/UTMStack
