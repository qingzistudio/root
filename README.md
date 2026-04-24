# Calendar Gen

Chrome extension prototype for turning natural-language text into reviewable calendar events and exporting them as one Apple Calendar friendly `.ics` file.

There is also a mobile web entry at `index.html` for iPhone/Safari use.

## What It Does

- Paste one or more event lines into the popup.
- Or grab selected text from the current page.
- Parse common time and location patterns from each line.
- Parse common Chinese, English, and simple Japanese daily phrases.
- Review and edit every candidate event.
- Export one `.ics` file that Apple Calendar can import.
- Confirm and ask macOS to open the downloaded `.ics` file in the default calendar app.

## Category Support

- Default reminder input, prefilled to `30` minutes before the event

## Supported Patterns

- Absolute date and time: `2026-04-21 09:30-10:30`
- Absolute date only: `2026-04-21`
- Relative words: `today`, `tomorrow`, `明天`, `后天`
- Weekdays: `Sunday`, `Monday`, `周五`, `星期六`
- Time formats: `9:30am`, `7pm`, `14:00`, `下午3点`
- Chinese numerals: `下午一点`, `明天下午一点半`
- Japanese daily forms: `明日の午後1時`, `月曜日の午前9時半`, `渋谷で夕食`
- Location markers: `@ Cafe`, `at Office`, `地点: 上海`
- Paragraph friendly splitting: newlines, `。`, `；`, `;`

Each non-empty line becomes one candidate event. This is deliberate. It avoids hiding parsing mistakes behind fake intelligence.

## Load The Extension

1. Open `chrome://extensions`
2. Enable Developer mode
3. Click `Load unpacked`
4. Select this directory

## Open On iPhone

1. Host this directory as a static site, or open `index.html` from a local/static server
2. Open the page in Safari on iPhone
3. Parse your text
4. Use `Share .ics` or `Download .ics`

The iPhone web version cannot silently write into Apple Calendar. iOS still controls the final import flow.

## Confirm Flow

- `Confirm & Open` downloads the generated `.ics` file without showing a save dialog.
- The extension then asks Chrome to open that downloaded file.
- On macOS, if `.ics` is associated with Apple Calendar, Calendar should open its normal import flow.
- This is not a silent write into your calendar database. The OS and Calendar app still control the final import step.

## Example Input

```text
Product review tomorrow 9:30am-10:30am at Office 12A
Family brunch Sunday 11am at home
Dentist 2026-04-24 14:00 @ Smile Studio
明日の午後1時にリマインド
家族ディナー 明日19時 渋谷で
```

## Limits

- No backend
- No recurring rules yet
- No account sync
- Parsing is heuristic, so review before export
- Default reminders are applied only to timed events, not all-day events
