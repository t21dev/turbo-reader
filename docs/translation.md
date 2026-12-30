# Translating articles

Turbo Reader can translate an article into 134 languages. It is off until you
turn it on: Settings > Reading > **Translate articles**. A Translate button
then works in the article's toolbar. The same menu switches back to the original.

(To translate Turbo Reader's own interface, see [translating.md](translating.md).)

## Which service does the work

| | Google (default) | Azure Translator |
|---|---|---|
| Set-up | None | A free key of your own, about 10 minutes |
| Cost | Free | Free up to 2 million characters a month |
| Reliability | A public address Google does not document or guarantee. It can refuse requests at times | An official service |

Turbo Reader uses Azure as soon as you save a key, and Google again when you
remove it. It never switches from one to the other by itself.

## Get an Azure Translator key

You need a Microsoft account and a credit or debit card. Azure uses the card to
check who you are, and the free tier is not charged.

1. Create an account at [azure.microsoft.com/free](https://azure.microsoft.com/free), or sign in to the one you have.
2. Open [Create Translator](https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation) in the Azure portal.
3. Fill in the form:
   - **Resource group**: choose *Create new* and give it any name, such as `turbo-reader`.
   - **Region**: *Global*.
   - **Name**: anything not taken yet, such as `turbo-reader-yourname`.
   - **Pricing tier**: *Free F0*. Azure allows one free Translator per subscription.
4. Choose **Review + create**, then **Create**, and wait for it to finish.
5. Choose **Go to resource**, then **Keys and Endpoint** under *Resource Management*.
6. Copy **KEY 1**.
7. In Turbo Reader, open Settings > Reading, turn on **Translate articles**, paste the key below it and choose **Save**. If you picked a region other than Global, type it too, as Azure shows it under *Location/Region* (for example `westeurope`).

## If it does not work

| Message | What to do |
|---|---|
| Azure did not accept the key | Copy the key again. If the resource is not Global, check that the region is filled in |
| Azure refused the request | The free allowance for this month may be used up. It starts again next month |
| Google Translate is refusing requests | Wait a while, or add an Azure key |
| This article is too long to translate | One article can have up to 200,000 characters |

## What is sent

Only when you translate an article: its title and text, straight from your
computer to the service. Addresses of links and pictures stay on your computer,
and so does everything else in your library. The Azure key is kept in Turbo
Reader's own database, unencrypted, and is sent only to Azure.

Search, Save as Markdown and AI agents keep using the original article.
