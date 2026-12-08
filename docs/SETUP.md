# Set up MailDesk

Start with the sample inbox to check that the extension opens. Connect a Google account when you’re ready to use real mail.

## Install in Firefox

1. Use **desktop Firefox 115 or newer**. Download [MailDesk_Firefox.zip](../builds/MailDesk_Firefox.zip). On GitHub’s file page, use the download icon if needed.
2. Type `about:debugging#/runtime/this-firefox` in the address bar and press Enter.
3. Select **Load Temporary Add-on…**, then choose the downloaded ZIP. If you downloaded the **whole repository** instead, extract it and select **extension/manifest.json**.
4. Click **MailDesk** in the extensions menu, then **Open sample inbox**. Open any sample message to see the predicted category and suggested reply.

Firefox removes a temporary add-on when you restart the browser. Repeat step 3 to load it again. [Firefox temporary installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)

## Connect your Gmail account

You need a Google account and access to a Google Cloud project where you can create an OAuth client. A **client ID** identifies your copy of MailDesk to Google. Keep the **MailDesk → Setup guide** tab open during these steps.

1. In [Google Cloud](https://console.cloud.google.com/projectcreate), create or select a project. Keep that project selected throughout setup.
2. Open the [Gmail API page](https://console.cloud.google.com/apis/library/gmail.googleapis.com) and click **Enable**.
3. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview). If prompted, click **Get started**, enter an app name and your contact email, and choose an audience. For a personal Gmail account, choose **External**. In testing mode, add your own email under **Audience → Test users**. For an internal college project, choose an account allowed by your organization.
4. Under **Data Access**, add and save `https://www.googleapis.com/auth/gmail.modify`.
5. Go to **Clients → Create client → Web application** and name it **MailDesk Firefox**.
6. In the **MailDesk setup page**, copy the address displayed in the **Authorized redirect URI** box. It begins with `http://127.0.0.1/mozoauth2/`. In Google Cloud, scroll to the **Authorized redirect URIs** section, click **Add URI**, paste the complete address, and choose **Create**. Leave the separate **Authorized JavaScript origins** section empty.
7. Copy the public **Client ID** ending in `.apps.googleusercontent.com`. Paste it into MailDesk’s **Google client ID** box, then click **Save client ID**. Keep the client secret and downloaded credential files private.
8. In **MailDesk → Inbox**, choose **Connect Gmail**, select your account, and approve access. Your email address appears at the top. Leave the tab open while older mail loads.

[Google OAuth setup reference](https://developers.google.com/workspace/guides/create-credentials) · [Firefox redirect URI reference](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/identity)

## Check the workflow

Open a received email from someone who can accept replies. Read the summary, edit the suggested text, and select **Approve & save draft**. Open **Drafts** in Gmail to see it. In sample mode, approval stays a practice action. To organize the live mailbox itself, choose **Apply Gmail labels** and review the confirmation.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| Connect Gmail opens the setup page | Save the public client ID in the Firefox setup guide, then return to the inbox. |
| Google shows “Invalid Origin” | Remove the entry from **Authorized JavaScript origins**. Put the full address from MailDesk under **Authorized redirect URIs**. |
| Google shows “redirect_uri_mismatch” | Compare the saved redirect address character for character. Use the address **inside** MailDesk’s setup page; the Firefox address bar points to a different page. |
| Access denied or organization-only access | Use the account listed as a test user, or an allowed account in your organization. A managed account may require administrator approval. |
| Gmail rate limit | Keep MailDesk open. It pauses and automatically resumes. A larger mailbox can take longer to index. |
| A message has no suggested reply | Check the explanation under **Reply draft**. Codes, spam and unmonitored senders are examples where replying is unnecessary. |

## Earlier Chrome edition

The [Chrome distribution](../builds/MailDesk_Chrome_Extension.zip) includes a **START-HERE.txt**. For a source checkout, go to `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `chrome/extension`. Use its **Setup guide** to register a **Chrome Extension** OAuth client with the item ID displayed there. The current Firefox edition and earlier Chrome edition use different sign-in flows.

## Optional: rebuild the classifier

The trained model ships inside the add-on. Python is only needed if you want to change the training examples. From the repository root on macOS or Linux:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r training/requirements.txt
python training/train.py
```

This recreates `extension/model.json` for Firefox. You can also pass a CSV path to the script. Include columns named `label` and `text`, with examples for each of the five categories. To try the rebuilt model, load the source manifest from `extension/` in Firefox and reload the add-on.
