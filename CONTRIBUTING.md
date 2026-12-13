# Contributing

Small, focused fixes and tests are welcome. Keep ClearSubs usable as an unpacked extension without a build step or runtime dependencies.

## Local workflow

1. Clone the repository.
2. Load the `extension` folder using **Load unpacked** on `chrome://extensions`.
3. Make the change and reload the extension.
4. Refresh the YouTube tab before testing the new version; injected scripts from an older version can otherwise remain in that page.
5. Include a focused description of the problem, changed behavior and validation in the pull request.

With Node.js 20 or later, run `npm ci` to install the development-only test dependency. Run `npm test` for the automated tests and `npm run check` for syntax and manifest validation. `npm run package` creates the installation ZIP using Python 3.

Use a test account for live checks and choose subscriptions you intend to remove. A test that clicks a real unsubscribe control changes that account.

## What needs a test

The highest-value tests cover behavior that could select the wrong target or overstate completion:

- A **Subscribe** button must never be treated as **Subscribed**.
- Only the expected unsubscribe action in the current visible menu is selected.
- A confirmation dialog must refer to the intended channel.
- Hidden menus and dialogs, duplicate nested menu items and unrelated page text must not cause an action.
- Pause, stop, page navigation and errors must prevent additional actions.
- Newly loaded subscription rows must be considered before completion.
- An unconfirmed UI transition must not be counted as a successful unsubscribe.

Use synthetic HTML fixtures for automated tests. Do not commit real account data, subscription exports or saved authenticated pages.

## Design constraints

- Keep permissions limited to the documented purpose. Do not add broad host access, credential access, telemetry or remote code.
- Keep site operations on the supported subscription page.
- Never start unsubscribing merely because a page or popup opened.
- Preserve explicit user initiation and visible progress, pause and stop controls.
- Stop on unsupported or ambiguous UI rather than trying speculative selectors.
- Do not work around sign-in challenges, CAPTCHA or server restrictions.
- State the difference between a processed queue and a refreshed final YouTube state.

## Issues

Include the extension version, Chrome version, YouTube interface language and a concise description of what happened. Redact channel lists and account details from screenshots. Never post cookies, credentials or tokens.

Contributions are provided under the project’s [MIT license](LICENSE).
