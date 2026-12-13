# Privacy

ClearSubs processes the YouTube subscription page locally in the tab where you invoke the extension.

## Information used

To perform the requested operation, ClearSubs reads the channel names, channel links, subscription controls and related status messages displayed on the supported YouTube page. It keeps run progress and the discovered channel list in memory while that page remains open.

The extension does not read cookies, passwords or authentication tokens. It uses the existing signed-in YouTube page in the same way that its controls normally work.

## Network activity

ClearSubs has no analytics service, advertising SDK, remote backend or remotely loaded executable code. It does not transmit your channel list or progress to the project’s maintainers or to another service.

Clicking YouTube’s controls causes YouTube’s own page to send its normal subscription changes to YouTube. That interaction is necessary to carry out an unsubscribe request.

## Export and retention

When you choose to export, ClearSubs creates a JSON file containing the discovered channel information and run details. The file is downloaded to your device. Treat that file as personal browsing information and share it only if you intend to do so.

ClearSubs does not maintain a remote copy of the export. Refreshing, closing or navigating away from the page discards the active in-memory controller and its progress. During an explicit refresh-and-verify operation, the open popup can temporarily retain the preceding report in memory; closing the popup discards that cache. The extension does not automatically resume a previous run.

Downloaded exports remain on your device until you remove them using your normal file tools. Uninstalling the extension does not delete files you previously downloaded.

## Permissions

The extension requests `activeTab` and `scripting`, which it uses to run its packaged content scripts after you invoke it on the supported page. It has no persistent host access and no background service.

## Reporting an issue

GitHub issues are public unless the repository explicitly offers a private reporting method. When reporting a problem, use synthetic channel names or redact personal information. Do not attach an unredacted channel export, cookies, tokens or account screenshots.
