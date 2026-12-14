---
title: Pending Security Engines
description: Accept or decline Security Engines waiting for enrollment
---

For security reasons, Engines are not enrolled without user verification. A table at the top of your Engines list will display all the waiting requests.
However, you can streamline this process using the "Auto-enroll" feature to automatically enroll your Security Engines.

## Usage

To accept or decline Security Engines waiting for enrollment, follow these steps:

1. Navigate to the [**Security Engines**](https://app.crowdsec.net/security-engines) page.
2. Make sure a Security Engine is pending enrollment

![Pending Security Engine](/img/console/security_engines/pending-se-table.png)

3. Select the Security Engines and apply the decisions you want about the request(s)

![Pending Security Engine](/img/console/security_engines/pending-se-info.png)

- Accepting the enrollment, we automatically place the selected Security Engines on your list.
- Deleting will decline the request and remove the selected request(s) from your table. This won't affect a new enroll on the same Engine.
