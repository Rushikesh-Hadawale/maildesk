# MailDesk

A browser extension that sorts Gmail messages, summarizes the email you open, and suggests a reply you can edit before saving it as a Gmail draft.

**Current edition:** Firefox 1.3.3 · **Try it offline:** six sample messages · **Runtime:** JavaScript, with a bundled classifier

[Setup guide](docs/SETUP.md) · [Download the Firefox add-on](builds/MailDesk_Firefox.zip) · [Project presentation](docs/presentation.pdf)

![MailDesk sample inbox showing a delayed delivery, its Complaint label, a short summary, and an editable reply](docs/screenshots/inbox.png)

## Try it in two minutes

1. Download the Firefox add-on linked above. If GitHub opens a file page, click **Download raw file**.
2. In desktop Firefox, open `about:debugging#/runtime/this-firefox` and click **Load Temporary Add-on…**. Select the ZIP. If your computer extracted it, select the **manifest.json** inside.
3. Open **MailDesk** from the extensions menu and select **Open sample inbox**.
4. Choose **Complaint → Parcel still missing**. Read the summary, edit the reply, and approve the practice draft. Sample mode works offline and uses fictional messages.

To use your own mailbox, follow the [Gmail connection steps](docs/SETUP.md#connect-your-gmail-account).

## What happens to an email?

| Step | What MailDesk does |
| --- | --- |
| Organize | Assigns Complaint, Support, Inquiry, Spam, or General using the subject and available preview. Filters and search help you find messages. |
| Read | Fetches the selected message and picks salient sentences for a short summary. **Show more** reveals the full text of a long email. |
| Draft | Uses local rules to recognize requests, announcements, complaints, and invitations. A meeting invitation offers attendance choices. A verification code gets a no-reply explanation. |
| Review | Lets you edit the suggested reply and save it in the original Gmail thread. You decide when to send it from Gmail. |
| Stay current | Checks Gmail history roughly every 15 seconds while open, stores mailbox progress locally, and backs off after quota errors. Applying category labels in Gmail is a separate, confirmed action. |

### Try a message of your own

Select **Classify pasted email** and enter a subject and body. The same local classifier predicts a category and the reply rules prepare a suggestion. This is a quick way to demonstrate the project without showing a personal inbox.

![Pasted password-reset request classified as Support with a relevant suggested response](docs/screenshots/classify.png)

## How it works

The training script uses pandas to read labeled text and scikit-learn to train **Multinomial Naive Bayes** on word counts. It exports the vocabulary and learned weights to JSON. The add-on loads that file in the browser. Summaries use sentence selection; reply generation uses message-specific rules. Both run locally without a paid AI service or API key.

The training set contains **52 labeled examples**: 50 project-authored messages and two brief business-email excerpts from the Enron corpus, labeled General for this project. Classification is an English-language teaching example; no accuracy benchmark is claimed. [Training data](training/examples.csv) · [Enron dataset source](https://huggingface.co/datasets/wottgott/enron-emails/viewer/default/train)

## Repository guide

| Path | Contents |
| --- | --- |
| [extension/](extension/) | Current Firefox add-on, including the inbox UI, local model, summary and reply logic, Google sign-in, and resumable sync |
| [training/](training/) | Labeled examples and the Python script for rebuilding the classifier |
| [docs/SETUP.md](docs/SETUP.md) | Installation, Google account setup, troubleshooting, and optional model training |
| [chrome/](chrome/) | Earlier Chrome 1.0.0 edition with its own setup and simpler reader and replies |
| [builds/](builds/) | Installable Firefox package and original Chrome distribution |
| [docs/presentation.pdf](docs/presentation.pdf) | Original project presentation, including proposed features |

## Account access and local data

Gmail access uses Google OAuth and the `gmail.modify` permission. The extension uses it to read messages, apply MailDesk labels when approved, and create drafts. Firefox stores the account-specific message index, previews, and sync checkpoint locally. **Disconnect** clears the active account’s local index. Google account access can be revoked through [Google Account connections](https://myaccount.google.com/connections).
