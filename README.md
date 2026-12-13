# ClearSubs

**A small, open-source Chrome extension for clearing YouTube channel subscriptions.**

ClearSubs works on YouTube’s [All subscriptions](https://www.youtube.com/feed/channels) page. It scans the channel list, then uses YouTube’s visible controls to unsubscribe one channel at a time after you explicitly start the operation.

The extension has an English and Turkish interface, progress reporting, pause/resume and stop controls, and an optional JSON export of the channels it discovers. The export is a reference list; it does not automatically restore subscriptions.

## Install in Chrome

This project is distributed as source code. It is **not listed in the Chrome Web Store**.

**[Download ClearSubs 1.0.2](https://github.com/haxcited/clearsubs/raw/refs/heads/main/downloads/clearsubs-1.0.2.zip)** · [SHA-256 checksum](https://github.com/haxcited/clearsubs/blob/main/downloads/SHA256SUMS)

1. Download the installation ZIP above, use **Code → Download ZIP**, or clone this repository.
2. Extract the ZIP to a folder you intend to keep.
3. Open `chrome://extensions` in Chrome.
4. Turn on **Developer mode**.
5. Select **Load unpacked** and choose the **`extension`** folder inside the extracted project. This is the folder containing `manifest.json`.
6. Open [YouTube’s All subscriptions page](https://www.youtube.com/feed/channels) and select ClearSubs from Chrome’s extensions menu.

Chrome documents this installation process in its [Hello World extension tutorial](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

### Update an unpacked installation

Replace the contents of the previously loaded `extension` folder with the files from the new package's `extension` folder. On `chrome://extensions`, press ClearSubs' **Reload** button. Then refresh the YouTube subscriptions page and scan again. Completed unsubscriptions remain in effect; the new scan discovers the remaining subscriptions.

Version 1.0.2 fixes a confirmed false mismatch for channel names ending in whitespace. YouTube can render `Unsubscribe from Example Channel ?`; the full channel name is still checked, with optional whitespace accepted before the question mark. The running version is shown in the popup and in-page panel so an older installation is easier to identify.

Version 1.0.1 fixed a delayed-timer case and kept verification badges and tooltip text out of channel names. Stop and account checks still run before the final DOM read and before every click.

## Use

1. Sign in to the YouTube account whose channel subscriptions you want to clear.
2. Open [All subscriptions](https://www.youtube.com/feed/channels).
3. Open ClearSubs and scan the list. Scanning may scroll the page to load additional channels.
4. Optionally export the discovered channel list before starting.
5. Confirm that you want to unsubscribe from all discovered channels, then start.
6. Keep the YouTube tab open. You can close the popup; the operation continues in the page. Reopen the popup to inspect progress, pause, resume or stop.
7. When processing finishes, choose **Refresh and verify**. ClearSubs reloads the YouTube page and scans the fresh result. If any subscriptions remain, review the result and start another run. A completed local queue is not, by itself, proof of the final server state.

Use one YouTube tab for the operation. Do not change accounts or navigate away while it runs. Refreshing, closing or navigating the tab ends the current run; it does not resume automatically after a reload.

Download the report before refreshing if you want to retain the list of removed channels. The popup may keep that report during verification while it remains open, but it is not a persistent backup.

ClearSubs waits between channels rather than sending a burst of requests. The intended baseline is approximately two seconds between channel operations, in addition to YouTube’s response time. The actual duration varies with the page and browser. If YouTube changes its interface or an action cannot be confirmed, the extension stops with an explanation instead of counting an uncertain result as a success.

## Türkçe kurulum ve kullanım

1. Yukarıdaki **Download ClearSubs 1.0.2** bağlantısından kurulum paketini indirin ve ZIP dosyasını çıkarın. **Code → Download ZIP** seçeneği de kullanılabilir.
2. Chrome’da `chrome://extensions` adresini açın.
3. Sağ üstteki **Geliştirici modu** seçeneğini açın.
4. **Paketlenmemiş öğe yükle** düğmesine basın. Projenin içindeki **`extension`** klasörünü seçin; seçtiğiniz klasörün içinde `manifest.json` olmalıdır.
5. [YouTube abonelikler sayfasını](https://www.youtube.com/feed/channels) açın. Doğru YouTube hesabında olduğunuzu kontrol edin.
6. Chrome’un eklentiler menüsünden **ClearSubs**’ı açıp listeyi tarayın. İsterseniz kanal listesini JSON dosyası olarak indirin.
7. Tüm kanal aboneliklerini iptal etme seçeneğini onaylayıp işlemi başlatın.
8. YouTube sekmesini açık tutun. Eklenti penceresini kapatabilirsiniz; işlemler sayfada devam eder. İsterseniz duraklatın veya durdurun.
9. İşlem bittiğinde **Sayfayı yenile ve doğrula** düğmesine basın. Eklenti sayfayı yenileyip güncel listeyi tarar. Abonelik kalmışsa sonucu inceleyip yeniden başlatın.

Bu işlem kanal aboneliklerini kaldırır. İndirilen JSON listesi başvuru amaçlıdır; otomatik geri alma özelliği değildir. Sayfa yenilenirse, sekme kapanırsa veya başka sayfaya geçilirse işlem kendiliğinden devam etmez.

İptal edilen kanalların kaydını saklamak istiyorsanız sayfayı yenilemeden önce raporu indirin. Açık eklenti penceresi doğrulama sırasında raporu geçici olarak koruyabilir; bu kalıcı yedek değildir.

**Mevcut kurulumu güncellemek için:** Yeni paketin `extension` klasöründeki dosyaları, Chrome'a daha önce yüklediğiniz `extension` klasöründekilerin üzerine kopyalayın. `chrome://extensions` sayfasında ClearSubs kartının **Yenile** düğmesine basın. YouTube sayfasını da yenileyip yeniden tarayın. Önceden tamamlanan iptaller korunur.

**1.0.2 düzeltmesi:** Adının sonunda boşluk bulunan kanallarda doğru onay penceresinin yanlışlıkla reddedilmesi giderildi. Soru işaretinden önceki boşluk kabul edilir; tam kanal adı doğrulaması korunur. Çalışan sürüm eklentide ve sayfadaki ilerleme panelinde gösterilir.

## Permissions and privacy

The manifest requests only:

| Permission | Purpose |
| --- | --- |
| `activeTab` | Temporarily access the tab where you invoke the extension. |
| `scripting` | Run the extension’s packaged scripts on the supported YouTube page. |

There are no persistent host permissions and no background service. ClearSubs does not request cookie access, browsing history, credentials or access to every website. It does not include analytics, a remote backend or remotely loaded code. Channel names and links are processed in the tab and included in a file only when you request an export.

Unsubscribing naturally causes YouTube’s own interface to communicate with YouTube. ClearSubs does not send your subscription list to its maintainers or another service. See [PRIVACY.md](PRIVACY.md).

## Scope and limitations

- Desktop Chrome with Manifest V3 support is the target. The extension declares Chrome 110 or later.
- English and Turkish YouTube subscription controls are supported. Other interface languages or changed YouTube layouts can cause the extension to stop.
- It operates on channel subscriptions through the visible page. It is not a tool for cancelling YouTube Premium, paid channel memberships or other purchases.
- It does not bypass sign-in, CAPTCHA, YouTube restrictions or rate limits.
- A pause or stop request cannot undo an unsubscribe action already sent to YouTube.
- UI-based automation can break when YouTube changes its page. Review the current page if the extension reports an error.

## Development

The extension is plain JavaScript, HTML and CSS. There is no build step for loading the `extension` folder into Chrome.

For development, use Node.js 20 or later and Python 3. From the repository root:

```bash
npm ci
npm test
npm run check
npm run package
```

Tests use Node.js’s built-in test runner. Packaging uses Python 3 and writes the distributable ZIP into `dist/`.

Source changes require reloading ClearSubs on `chrome://extensions`. Refresh the YouTube page afterwards so an older injected controller is not still running.

Automated tests use synthetic DOM fixtures. They check specific supported UI cases without accessing a real YouTube account. Passing these tests does not establish compatibility with every live YouTube layout or prove that a particular account’s subscriptions have been removed. A live smoke test requires installing the extension and observing the result on the account concerned.

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution and validation guidance.

## Chrome Web Store submission

The current public distribution is GitHub; no Chrome Web Store listing has been published yet. A separate upload package puts `manifest.json` directly at the ZIP root, as required by the store:

```bash
python3 scripts/package.py --store
```

[Download the 1.0.2 store upload ZIP](https://github.com/haxcited/clearsubs/raw/refs/heads/main/downloads/clearsubs-webstore-1.0.2.zip). This ZIP contains the same extension code as the local install package. Do not upload the ordinary install ZIP, whose manifest is nested in a folder.

See [Chrome Web Store listing drafts and submission notes](docs/chrome-web-store.md). Store screenshots, publisher account details and a successful end-to-end live test remain necessary before submission. Preparing this package does not mean the extension has been reviewed or approved by Google.

## License

[MIT](LICENSE). ClearSubs is an independent project and is not affiliated with YouTube or Google.
