# Security policy

MyHandyBox is an independently maintained, source-available productivity application published under the SunviWorks brand. It may handle personal or sensitive information, including secrets associated with bookmarks.

Source availability enables independent inspection; it does not establish that the software is free of vulnerabilities or suitable for every security requirement.

For details of the application's intended security design, protections and limitations, see the [security overview](docs/04-security-overview.md) accompanying the relevant release.

## Supported versions

Security maintenance is provided on a best-effort basis for the latest officially published stable release of MyHandyBox.

| Version | Security maintenance |
| --- | --- |
| Latest stable release | Best effort |
| Older releases | Not routinely maintained |
| Unofficial builds, forks and user-modified versions | Not supported |

Where practical, important security fixes will be made available through official GitHub releases. Users should check for updates and apply relevant fixes. No guaranteed response time, fix deadline or support period is offered.

## Reporting a security vulnerability

Please report suspected vulnerabilities privately to **myhandybox.support@gmail.com**.

Suggested subject: `[Security] MyHandyBox - brief description`

Where possible, include:

- The MyHandyBox version and operating system.
- A short description of the issue and its potential impact.
- Steps to reproduce it safely, using synthetic data.
- Relevant, sanitised screenshots or logs if they help explain the issue.

**Do not include real passwords, API keys, tokens, encryption keys, private bookmarks, user data or other sensitive information.** Redact sensitive details before submitting a report.

Please do not post vulnerability details in public GitHub issues, pull requests or other public channels before giving the maintainer a reasonable opportunity to investigate and address the issue.

Test only installations and systems that you own or have explicit authorisation to test. Do not access other users' data, disrupt systems, or attempt to obtain real credentials.

We welcome good-faith vulnerability reports. Reports will be reviewed as maintainer availability permits. No financial reward or guaranteed resolution time is offered. Code contributions and unsolicited pull requests are not accepted; please report the issue and describe suggested improvements instead.

## Using MyHandyBox securely

- Obtain MyHandyBox from the official SunviWorks repository or its published releases: https://github.com/SunviWorks/MyHandyBox
- Use a trusted, updated operating system, browser, .NET installation and other required dependencies.
- Keep your operating system account, devices and application credentials secure. Lock your device when unattended and avoid granting access to untrusted people or software.
- Treat secrets stored in bookmarks as confidential. Do not disclose passwords or tokens to others. Take care when copying information, using screen sharing, exporting files or sharing screenshots.
- Do not expose a local application to other devices or networks unless you understand the implications and have appropriate protections in place.
- Keep secure backups of important data, and test recovery where appropriate. Protect backup files with the same care as the original data.
- Do not rely on MyHandyBox as your only copy of critical information or as the sole security control protecting valuable accounts.
- An SVG file can carry scripts, so a note never stores one: when you import Markdown files, their SVG files are saved as PNG pictures, drawn in your browser where nothing in them runs.
- If you add the optional Mermaid library to draw diagrams in notes, take it with the command on the Settings page (jsDelivr, a public copy of the official npm package) or from the Mermaid project itself, and keep it updated. If you use MyHandyBox at work, please check your organisation's policies before adding third-party libraries. Ensuring compliance is your responsibility. It is third-party code that MyHandyBox does not ship or check; MyHandyBox runs it in an isolated frame that cannot read your data, with its requests to the internet blocked by the browser. A browser cannot block every way of signalling out, so a hostile copy could still leak the text of the diagrams it draws.
- Review the source and dependencies of any modified version before running it. An unofficial build may behave differently from the official release.
- Follow your employer's security policies when using MyHandyBox for work. Obtain authorisation before storing or using organisational secrets.

Security depends on the application, its dependencies, the device, its configuration and the way it is used. No application can protect against every threat, including all circumstances in which a device, operating system or user account is compromised.

## Contributions and feedback

MyHandyBox is founder-led and does not currently accept external code contributions. Security reports, bug reports and feature suggestions are welcome. For ordinary support or feedback, contact **myhandybox.support@gmail.com**.

This policy describes current maintenance practices; it does not limit any mandatory rights or remedies under applicable law.
