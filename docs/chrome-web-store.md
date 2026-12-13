# Chrome Web Store submission draft

This document contains proposed listing text and reviewer notes for ClearSubs 1.0.2. It is a preparation document, not evidence that the extension has been submitted, approved or fully validated in live use.

## Listing

**Name:** ClearSubs — YouTube Unsubscriber

**Short description:** Review and unsubscribe from YouTube channels in a controlled queue. Local-only, with pause, stop, and export controls.

### Detailed description

ClearSubs helps you review and clear your YouTube channel subscriptions from YouTube’s All subscriptions page.

Open ClearSubs, scan your subscriptions and review the result. When you explicitly confirm and start, the extension uses YouTube’s visible controls to unsubscribe one channel at a time. It checks the channel-specific confirmation and resulting subscription state before continuing.

Features:

- Scan the subscription list, including channels loaded as the page scrolls.
- Start only after an explicit confirmation.
- Follow progress and pause, resume or stop the queue.
- Export the discovered channel list and run report as a local JSON file.
- Refresh and verify the subscription list after processing finishes.
- Use an English or Turkish interface.

Keep the YouTube tab open while the queue runs. You can close the extension popup. Refreshing, closing or navigating away from the YouTube page ends that run; it does not restart automatically.

ClearSubs processes channel names, channel links and progress locally. It has no analytics service or remote backend and does not send your subscription list to its maintainers. An export is created only when you request it. YouTube’s own interface sends the subscription changes to YouTube as part of the requested operation.

ClearSubs works with desktop YouTube’s English and Turkish subscription controls. It stops when an action cannot be verified or the page layout is unsupported. It manages channel subscriptions; paid memberships and YouTube Premium are outside its scope. A downloaded channel list is a reference, not an automatic restore feature.

ClearSubs is open source under the MIT license. It is an independent project and is not affiliated with YouTube or Google.

## Privacy tab draft

### Single purpose

ClearSubs helps users review and remove their YouTube channel subscriptions through a user-initiated, sequential workflow on YouTube’s All subscriptions page.

### Permission justification: activeTab

Used to temporarily access the YouTube All subscriptions tab after the user invokes the extension. Access is used to read subscription controls and report progress. The extension does not request persistent access to websites.

### Permission justification: scripting

Used to inject the extension’s packaged scripts into the supported YouTube subscriptions page after user invocation. These scripts scan subscription controls and perform explicitly requested unsubscription actions.

### Data handling summary

Channel names, channel links, subscription states and related progress messages are processed locally in the active tab. ClearSubs does not transmit this information to its developers or third-party services. The user can explicitly download a JSON report to their own device. YouTube’s page sends the requested subscription changes to YouTube. Refreshing or closing the tab discards the page’s in-memory progress; an open popup may temporarily retain a report during verification. Downloaded reports remain on the user’s device until the user deletes them.

**Dashboard classification is still pending.** Review the current Privacy tab definitions before choosing the exact data-category checkboxes and certifications. Local processing must not be described as “no user data is processed.” The selections, listing, privacy policy and actual behavior must agree.

### Remote code

ClearSubs 1.0.2 does not load or execute remotely hosted code. All JavaScript used by the extension is included in its package. It does not download executable JavaScript or WebAssembly at runtime.

## Public links

| Field | URL |
| --- | --- |
| Project / source | https://github.com/haxcited/clearsubs |
| Privacy policy | https://github.com/haxcited/clearsubs/blob/main/PRIVACY.md |
| Support | https://github.com/haxcited/clearsubs/issues |

The publisher's account name and verified contact information must be supplied separately in the Developer Dashboard.

## Reviewer test instructions

1. Sign in to a test YouTube account with a few channel subscriptions. ClearSubs does not require a separate extension account.
2. Open https://www.youtube.com/feed/channels and invoke ClearSubs from Chrome’s extensions menu.
3. Select **Scan subscriptions**. Scanning reads the list and may scroll the page; it should not unsubscribe from a channel.
4. Optionally use **Export channel list & report** and inspect the downloaded JSON file.
5. Enable the explicit confirmation checkbox and select **Unsubscribe from all**. This removes real channel subscriptions from the selected test account.
6. Observe the sequential confirmations and progress. Test **Pause**, **Resume** and **Stop**. A stop cannot undo an action already sent to YouTube. After stopping, close any remaining YouTube dialog, rescan and start again if needed.
7. When the queue finishes, select **Refresh and verify**. This reloads YouTube and scans the fresh list. The extension reports verified completion only when it recognizes YouTube’s explicit empty-subscriptions state.
8. Reopening the popup while the same page remains open should show the existing run. Refreshing or navigating the page must not automatically start a new removal run.

Use a test account for screenshots and review materials. Public issue reports should use synthetic or redacted channel information.

## Package and distribution

Build the dedicated upload package with:

```bash
python3 scripts/package.py --store
```

Confirm that `manifest.json` is at the ZIP root alongside the extension scripts and popup. The ordinary source-install ZIP has an enclosing directory and is not the intended Store upload package.

**Suggested first distribution: Unlisted.** This makes the listing accessible through its link while the initial version is being validated. Unlisted publication still goes through Chrome Web Store review; it does not waive review or policy requirements. Public distribution can be selected when the release is ready for wider use.

## Before submission

- Provide the publisher account information, verified contact details and required account setup.
- Prepare accurate product screenshots and required Store graphic assets. The repository currently includes extension icons, but no completed Store screenshot set or promotional tile.
- Complete an end-to-end live test of version 1.0.2, including the final refresh-and-verify step. Automated tests use synthetic fixtures. A live run exposed a false confirmation mismatch for a channel name ending in whitespace. Version 1.0.2 addresses that observed matching bug; successful live completion of the entire updated workflow has not yet been established.
- Review the final package, current Privacy tab selections, listing text and support/privacy links together before submitting.

## Official preparation references

- [Prepare your extension](https://developer.chrome.com/docs/webstore/prepare)
- [Publish in the Chrome Web Store](https://developer.chrome.com/docs/webstore/publish)
- [Complete your listing information](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)
- [Fill out the privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
