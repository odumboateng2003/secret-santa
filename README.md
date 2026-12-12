# 🎄 Secret Santa

A free, mobile-friendly Secret Santa web app. The organiser (admin) creates a group, adds the people with a password for each one, and shares a single link. Each person logs in with their name and password, spins a Christmas wheel, scratches a foil card and finds out who they will give a gift to.

Nobody can pick themselves, nobody can be picked twice, and nobody can see anyone else's result.

## Links

| What | Link |
| --- | --- |
| Website | https://secret-santa-ba4dd.web.app |
| Admin login | https://secret-santa-ba4dd.web.app/admin.html |
| Friends' link (one per set) | `https://secret-santa-ba4dd.web.app/index.html?set=<SET_ID>` |

The friends' link is created for you on the admin page (open a set and press **Copy link**). The admin signs in with the email and password created in Firebase Authentication.

## What it does

### Friends' side (`index.html`)

1. Opens from the link and shows a festive login page (string lights, glowing tree, falling presents, bells and stars).
2. The person types their **name and password** and presses **Login to spin**.
3. A Christmas wheel appears. It shows **emojis only, no names**.
4. They press **Spin**. The system decides the match first, then the wheel animates and lands on a segment.
5. A **scratch card** appears. The name is hidden under foil and is revealed by scratching it.
6. When about half is scratched, the foil fades and about 20 seconds of **confetti** starts.
7. The final screen shows the name in big letters with a dancing elf, two lit Christmas trees and falling snow.
8. Logging in again later (even on another phone) goes straight to the final screen with the same name. Nobody can spin twice.

### Admin side (`admin.html`)

1. Log in with email and password (👁 shows or hides the password).
2. **Home:** create a new set, search your sets, and open one. Each card shows Active or Closed, how many have spun, and when it was created.
3. **Set page:**
   - The set link with a **Copy link** button and a **Preview** link.
   - A progress bar showing how many people have spun.
   - **Make ACTIVE / Stop** to open or close the link, and **Delete this set**.
   - **Add a person** with a name and a password. Leave the password empty (or press 🎲) to generate one. "Add many people at once" accepts `Name, password` per line.
   - A table with every person: password (hidden, 👁 to show, 📋 to copy a ready-to-send message), date added, status (Spun or Waiting) and **who they got**.
   - **Reset** lets someone spin again. **Remove** deletes a person who has not spun and has not been picked.
4. Every set is separate: its own link, its own people, its own passwords.

## Technologies

| Technology | Used for |
| --- | --- |
| HTML, CSS, JavaScript (ES modules) | All pages. No framework and no build step |
| Firebase Authentication (Email/Password) | Admin login |
| Cloud Firestore | Database for sets, people and results (live updates with `onSnapshot`) |
| Firebase Hosting | Free hosting for the website |
| Firebase Security Rules | Control who can read or write each document |
| Web Crypto API (SHA-256) | Turns name + password into a private document key |
| Canvas API | The wheel, the confetti and the scratch card |
| SVG + CSS animations | Trees, twinkling lights, dancing elf, falling items |
| Git and GitHub | Version control and backup |
| Node.js, npm, `firebase-tools` | Command line used to deploy |
| VS Code | Code editor |

It runs on the free Firebase **Spark** plan.

## Project structure

```
secret-santa/
├── README.md
├── firebase.json          # hosting settings (public folder, no-cache headers)
├── .firebaserc            # which Firebase project to use
├── .gitignore
└── public/                # everything inside is uploaded to the website
    ├── index.html         # friends' page: login, wheel, scratch card, result
    ├── admin.html         # admin page
    ├── styles.css         # shared styles and animations
    ├── shared.js          # password key (SHA-256) and password generator
    ├── firebase-config.js # Firebase project settings
    └── 404.html           # page not found
```

## How the data is stored

```
sets/{setId}
    name        "Christmas 2026"
    active      true or false (the link only works when true)
    createdAt   number (time)
    people      [ { id, name } ]   names only, no passwords and no results
    taken       [ personId ]       who has already been picked (sorted, not linked to anyone)
    spun        [ personId ]       who has already spun (sorted, not linked to anyone)

sets/{setId}/members/{key}
    key         SHA-256( setId | name | password ) in lowercase
    personId    the id used in the lists above
    name, password, addedAt
    picked      personId of the person they got, or null
```

The `taken` and `spun` lists are sorted so their order never reveals who got whom. The real match (`picked`) lives only in the person's own document.

## How the pick works (selection logic)

When someone presses Spin, the browser runs one **Firestore transaction**. A transaction means that if two people spin at the same moment, the database handles them one after the other, so the same person can never be picked twice.

1. Read the set document and the spinner's own document. Stop if the set is closed or they already have a result.
2. `free` = people who are **not already taken** and are **not the spinner**.
3. `waiting` = people who **have not spun yet**, excluding the spinner.
4. Remove the **dead-end choices**. A choice is a dead end if, after it, only one person is still waiting to spin and the only person left to pick is that same person (they would get themselves). Those choices are removed from `free`.
5. Pick **one at random** from what is left.
6. In the same transaction save `picked` on the spinner and add to `taken` and `spun`.
7. Only after this, the wheel animates and lands on the chosen segment, so the wheel is only the show. The result is already decided and saved.

```js
const waiting = list.filter((p) => !spun.includes(p.id) && p.id !== giverId);
const free = list.filter((p) => !taken.includes(p.id) && p.id !== giverId);
const safe = free.filter((rcv) => {
  const freeAfter = list.filter((p) => !taken.includes(p.id) && p.id !== rcv.id);
  const lastOneStuck =
    waiting.length === 1 && freeAfter.length === 1 && freeAfter[0].id === waiting[0].id;
  return !lastOneStuck;
});
const pool = safe.length ? safe : free;
const chosen = pool[Math.floor(Math.random() * pool.length)];
```

Result: everyone gets exactly one person, nobody gets themselves, nobody is picked twice, and the last person to spin is never stuck with their own name. The order is random, not the order of the list.

## Privacy and security

- Passwords are not case sensitive. The key `SHA-256(setId | name | password)` is the document id, so a person can only open their own document by knowing both their name and password. Wrong guesses find nothing.
- Friends can read the set document, which has names only. It has no passwords and no links between people.
- Only the logged-in admin can list members, see passwords, and see who got whom.
- Rules for friends can only change `taken` and `spun` on an active set, and only change `picked` on a member who has not picked yet.
- The values in `firebase-config.js` only identify the project. They are not secrets. The admin password is never stored in the code.
- Use passwords that are not easy to guess, because the name and password protect each person's result.

Firestore security rules:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /sets/{setId} {
      allow get: if true;
      allow list: if request.auth != null;
      allow create, delete: if request.auth != null;
      allow update: if request.auth != null
        || (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['taken', 'spun'])
            && resource.data.active == true);

      match /members/{memberId} {
        allow get: if true;
        allow list: if request.auth != null;
        allow create, delete: if request.auth != null;
        allow update: if request.auth != null
          || (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['picked'])
              && resource.data.picked == null);
      }
    }
  }
}
```

The key for a person (`shared.js`):

```js
export async function keyFor(setId, name, password) {
  const text = setId + "|" + name.trim().toLowerCase() + "|" + password.trim().toLowerCase();
  const bytes = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
```

## Design code

**Twinkling lights** (string of bulbs and lights on the trees):

```css
.lightstring span { animation: twinkle 1.3s ease-in-out infinite; }
.lt { animation: twinkle 1.3s ease-in-out infinite; }
@keyframes twinkle {
  0%, 100% { opacity: 0.25; }
  50% { opacity: 1; }
}
```

**Falling presents, trees, stars and bells** (each emoji has its own position, speed and delay):

```html
<div class="snowfall" aria-hidden="true">
  <i style="left:4%;animation-duration:9s;animation-delay:0s">🎁</i>
  <i style="left:21%;animation-duration:10s;animation-delay:4s">🎄</i>
</div>
```

```css
.snowfall { position: fixed; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; }
.snowfall i { position: absolute; top: -40px; font-size: 24px; animation: drop linear infinite; }
@keyframes drop {
  0% { transform: translate(0, 0) rotate(0deg); }
  50% { transform: translate(22px, 50vh) rotate(180deg); }
  100% { transform: translate(-12px, 108vh) rotate(360deg); }
}
```

**Dancing elf** (sways and hops twice per cycle):

```css
.dancer { transform-box: fill-box; transform-origin: 50% 100%; animation: dance 1.4s ease-in-out infinite; }
@keyframes dance {
  0% { transform: rotate(-8deg) translateY(0); }
  25% { transform: rotate(0deg) translateY(-14px); }
  50% { transform: rotate(8deg) translateY(0); }
  75% { transform: rotate(0deg) translateY(-14px); }
  100% { transform: rotate(-8deg) translateY(0); }
}
```

**Wheel with emojis** (names are never drawn):

```js
ctx.save();
ctx.translate(r, r);
ctx.rotate(start + arc / 2);
ctx.translate(r - 80, 0);
ctx.rotate(Math.PI / 2);
ctx.textAlign = "center";
ctx.textBaseline = "middle";
ctx.font = size + "px sans-serif";
ctx.fillText(emojis[i % emojis.length], 0, 0);
ctx.restore();
```

**Landing the wheel** on the chosen person (6 full turns, then stop on their segment):

```js
const arc = 360 / people.length;
const jitter = (Math.random() - 0.5) * arc * 0.6;
wheel.style.transform = "rotate(" + (360 * 6 - k * arc + jitter) + "deg)";
```

**Scratch card** (scratching erases the foil; when about 45% is clear it reveals the name):

```js
ctx.globalCompositeOperation = "destination-out";
ctx.lineWidth = 44;
ctx.lineCap = "round";
ctx.beginPath();
ctx.moveTo(last.x, last.y);
ctx.lineTo(p.x, p.y);
ctx.stroke();
```

**Confetti** (about 20 seconds, red, green, white and gold pieces drawn on a canvas):

```js
const cols = ["#c62828", "#1b5e20", "#ffffff", "#ffd54f", "#ef5350", "#66bb6a"];
const end = Date.now() + 20000;   // stops after 20 seconds
```

## Set up from scratch

1. **Firebase:** create a project (free Spark plan, Google Analytics off). Turn on **Firestore Database**, and **Authentication** with the Email/Password method. Add one admin user.
2. **Web app:** in Project settings, General, Your apps, register a Web app and copy the `firebaseConfig` block.
3. **Config:** put that block in `public/firebase-config.js`:

```js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

const firebaseConfig = { /* paste your values here */ };

export const app = initializeApp(firebaseConfig);
```

4. **Rules:** in Firestore, Rules, paste the security rules above and publish.
5. **Tools:** install Node.js (version 22 LTS works best), then:

```powershell
npm install -g firebase-tools
firebase login
firebase init hosting
```

   Answers: use an existing project, public directory `public`, single-page app **No**, GitHub deploys **No**, and **do not overwrite** `index.html`.
6. **No cache** (so updates show at once), in `firebase.json`:

```json
{
  "hosting": {
    "public": "public",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "headers": [
      { "source": "**", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] }
    ]
  }
}
```

7. **Publish:**

```powershell
firebase deploy --only hosting
```

## Everyday commands

| Task | Command |
| --- | --- |
| Update the live website | `firebase deploy --only hosting` |
| Save changes to GitHub | `git add .` then `git commit -m "message"` then `git push` |
| Log in to Firebase again | `firebase login --reauth` |

GitHub only stores the code. The website changes only when you run the deploy command, so do both after every change.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Your credentials are no longer valid" | Run `firebase login --reauth`, then deploy again |
| Changes do not show on the website | Run the deploy command, then refresh the page (Ctrl+F5) |
| "Could not load. Check your internet" | Check the internet. Check that `index.html` is the complete latest file |
| Wheel or buttons act strangely after a paste | A line was lost when pasting. Replace the whole file instead of part of it |
| `Could not resolve host: github.com` | Network problem. Check the internet or VPN and push again |
| `Assertion failed ... UV_HANDLE_CLOSING` after login | A harmless Node 25 message. If deploy itself fails, use Node 22 LTS |
| "Name or password is not correct" | Check the name and password on the admin page (passwords are not case sensitive) |