# Privacy

Turbo Reader is a feed reader that runs on your computer. It has no account,
no analytics, no telemetry and no server of its own. Nothing you read, save or
star is sent to the people who make it.

## What stays on your computer

Everything Turbo Reader keeps is stored in its data folder:

- your feeds, folders and their order
- the articles it has fetched, what you have read, starred or hidden
- your settings, window size and position
- the notification history (the last 200 entries)
- the key for the AI agent server, if you made one
- your Azure Translator key, if you added one, stored as it is, without
  encryption

The data folder is the normal per-user app data folder for
`dev.t21.turbo-reader` (on Windows, `%APPDATA%\dev.t21.turbo-reader`). The
portable Windows build keeps it in a `data` folder next to the exe instead,
and the Microsoft Store version in its own package folder
(`%LOCALAPPDATA%\Packages\TriptoAfsin.TurboReader_py9gkaefmesmp\LocalState`),
which Windows deletes when you uninstall it. Delete that folder and everything
is gone.

## When it goes online

Turbo Reader connects to other systems only for these:

- **The feeds and websites you add.** It fetches each feed to look for new
  articles, and the site's icon. When you choose "Load full content", it
  fetches that article's page. If you turn on always loading full articles,
  for a feed or for all of them in Settings, it does so when you open an
  article. Each request goes straight from your computer
  to that site, which sees your IP address as it would in a browser.
- **Pictures and videos inside articles.** These load from wherever the
  publisher put them, the same as on their website. YouTube videos play inline
  only if you turn that on in Settings, and then through
  `youtube-nocookie.com`.
- **A translation service, if you turn translation on.** It is off until you
  switch it on in Settings > Reading. When you then translate an article, its
  title and text go to Google (`translate.googleapis.com`), or to Microsoft
  (`api.cognitive.microsofttranslator.com`) if you added your own Azure key.
  Links and pictures in it are not sent. The service sees your IP address.
  Which language an article is written in is worked out on your computer.
- **The website and GitHub, to check for a new version.** Once when the app
  opens, it asks for the latest Turbo Reader release number in three places at
  once: the website (`turbo-reader.t21.dev/latest.json`), GitHub's API
  (`api.github.com/repos/t21dev/turbo-reader/releases/latest`), and GitHub's
  latest-release page (only to see which version it points to). Asking all
  three means one of them being down, busy or behind doesn't matter. Turn this
  off in About. Cloudflare (which hosts the website) and GitHub see your IP
  address; the requests carry nothing about you or your library.
  The Microsoft Store version never does this: the Store updates it.

Links you open from an article open in your own browser, not in Turbo Reader.

## AI agents

The agent server is off unless you turn it on in Settings > AI agents. When it
is on, it answers programs on this computer, or on your local network if you
allow that, and only those that present the key you created. An agent you
connect can read your library. If its key has write access, it can also add
and remove feeds, mark and star articles, and refresh. What an agent does with
what it reads is up to that agent and its maker.

An agent can also start `turbo-reader --mcp` itself on this computer, with the
app closed. That talks only to the agent that started it, reads your library,
and changes nothing unless it was started with `--allow-write`.

Changes agents make through the app's agent server are listed in the
notification bell, under the agent's name.

The Turbo Reader skill is written into an agent's folder (such as
`~/.claude/skills/turbo-reader/`) only when you click Install there, and Remove
deletes only that folder. To see whether an installed copy is current, the app
reads it on your computer; nothing about it leaves your machine.

## Downloads

Release files are hosted on GitHub. Each release has a `SHA256SUMS.txt` so you
can check a download is the file that was built.

## Questions

Open an issue at <https://github.com/t21dev/turbo-reader/issues>. This policy
changes only with the app, and the changes show in this file's history.
