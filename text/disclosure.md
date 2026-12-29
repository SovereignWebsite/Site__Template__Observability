# What a site says about sg-obs: plain-language text for the meter and about pages

Copy, adjust the site name, and keep it true: if a site changes what sg-obs sends, it changes this text in the same commit.

## For the meter page (newsroom.sgit.ai/meter/), a short section

### What this site counts

This site counts how its pages are read, without cookies and without knowing who you are. When you open a page, your browser sends one note; when you leave it, one more. The notes say which page, which site you came from (the site's name only, not the page), whether the screen is a phone, tablet or desktop, how many seconds the page was in front of you, how far down you scrolled, and, if you use the reading meter, the share you read, which sections you read, your usefulness rating and any reason you gave for not paying. If this site turns it on, they also carry a two-letter country code that your browser works out from its own time-zone setting (for example PT for Europe/Lisbon); nothing asks where you are, and the time zone itself is not sent. If this site counts returning visitors, your browser also keeps a random code in this site's local storage (not a cookie) and adds it to each note, so we can tell a returning visitor from a new one without knowing who you are; it is replaced with a new one after 30 days, it is deleted if your browser sends Do Not Track or Global Privacy Control, Pause deletes it, and clearing the site's data or using another browser gives a new one. They never include your balance, what you paid, your personas or your reading history.

Each note is sealed in your browser to our key before it leaves, and dropped into a write-only box in an encrypted vault. Nobody but us can open it. A random number, new for every page visit, links the two notes of that visit; your browser does not keep it, but it is stored with the notes in our private vault (it lets us join the two notes and spot automated visits). Unless this site also says it uses a visitor code (below), nothing links one visit to the next. We never see your IP address; the vault service the notes go to (SG/Send, at dev.send.sgraph.ai) does, as any server your browser talks to does. No analytics company is involved. We keep the individual notes for up to 400 days and the daily totals for as long as the site runs. Where a site counts files sent, the four file steps (how many, size, type, way) are kept only as counts per hour, never as notes, and never next to a visitor code; a public page shows any count under 5 as "fewer than 5", while our private vault keeps the exact small counts. Where a site counts sign-ins, new identities and keys, those steps are kept the same way, as counts per hour only, so they never show that one browser holds more than one identity; they hold no name, no key and no account. From client v1.6.4, a read note and a step also say input "yes" or "no": whether this page load has had a click, a tap, a key press or a wheel turn from you. Only that one word, never where, what or when; it helps us tell people from crawlers.

To see every note this page has sent, exactly as it was before it was sealed, press <span data-sg-obs-panel></span> (it lists them for this page only and keeps nothing). If a site records usage, the notes also say which step was used, such as "quiz finished", never what you entered.

If your browser sends Do Not Track or Global Privacy Control, nothing is sent. You can also pause it on this device: <span data-sg-obs-switch></span>

What we do with it: a daily report of page views and reading, as counts, read by Dinis Cruz and the agents he names. [How it works](https://github.com/SovereignWebsite/Site__Template__Observability).

## For the about page, two sentences

This site counts page views and how pages are read, without cookies and without knowing who you are: each page you open sends two short notes, sealed in your browser and readable only by us, and Do Not Track or Global Privacy Control turns it off. The details, and a switch to pause it, are on [the meter page](../meter/#what-this-site-counts).
