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

> [!NOTE]
> **In one sentence:** when a person presses Spin, the app looks at who is still free to be picked, removes any choice that would leave the very last person stuck with their own name, and picks one of the rest at random. All of this happens in one safe database step, so two people can never take the same person.

### The idea in plain words

Think of a hat with everyone's name in it:

- You **cannot** draw your own name.
- A name that someone else already drew is **taken out of the hat**.
- Before you draw, the app quietly checks that your draw will not leave the last person with only their own name. A name that would cause this is hidden from your draw.
- Then it draws **one name at random** for you.

The wheel is only for show. The match is decided and saved first, then the wheel animates and lands on it.

### Words used in the code

| Word in the code | What it means |
| --- | --- |
| `giverId` | The person who pressed Spin (the one giving a gift) |
| `list` | Everyone in the set |
| `taken` | People who have already been picked by someone. They cannot be picked again |
| `spun` | People who have already spun |
| `waiting` | People who still have to spin (not counting the person spinning now) |
| `free` | People the spinner is allowed to pick right now: not already taken, and not themselves |
| `safe` | The `free` people, after removing the dead-end choices (see Step 3) |
| `pool` | The final list the random pick is made from |
| `chosen` | The random winner. This is the spinner's match |

### Step by step (the code explained)

Together, the steps below are the complete selection code. It lives in `public/index.html`, inside the Spin button handler.

**Step 1: Open the safe box (a transaction) and check the basics**

```js
const choice = await runTransaction(db, async (tx) => {
  const setSnap = await tx.get(setRef);      // read the set (people, taken, spun)
  const memSnap = await tx.get(memRef);      // read the spinner's own record
  const data = setSnap.data();
  const mem = memSnap.data();
  if (!data.active) throw new Error("Secret Santa is closed right now.");
  if (mem.picked) throw new Error("You have already spun.");
```

- A **transaction** is a safe box: the database reads and writes everything as one block. If two people press Spin at the same moment, the database runs one after the other, so they can never both take the same person.
- If the set is closed, or this person already spun, the code stops here. That is why nobody can spin twice.

**Step 2: Find who is "waiting" and who is "free"**

```js
const list = data.people || [];
const taken = data.taken || [];
const spun = data.spun || [];
const giverId = mem.personId;

const waiting = list.filter((p) => !spun.includes(p.id) && p.id !== giverId);
const free = list.filter((p) => !taken.includes(p.id) && p.id !== giverId);
```

- `waiting` = people who have **not spun yet**, other than me.
- `free` = people who are **not already taken** and are **not me**.
- The `p.id !== giverId` part is the line that makes it impossible to pick yourself.
- The `!taken.includes(p.id)` part is the line that makes it impossible to pick someone twice.

**Step 3: Remove dead-end choices (the most important rule)**

```js
const safe = free.filter((rcv) => {
  const freeAfter = list.filter((p) => !taken.includes(p.id) && p.id !== rcv.id);
  const lastOneStuck =
    waiting.length === 1 && freeAfter.length === 1 && freeAfter[0].id === waiting[0].id;
  return !lastOneStuck;
});
```

> [!IMPORTANT]
> This is the rule that guarantees **everyone always gets someone**, however many people are in the set.

How to read it, one choice at a time:

- `rcv` is one possible person I could pick.
- `freeAfter` is who would still be left to be picked **after** I pick `rcv`.
- `lastOneStuck` is true when **exactly one person is still waiting to spin** and the **only person left for them to pick is themselves**. That person would be stuck.
- `return !lastOneStuck` means: keep this choice only if it does not cause that.

Why only `waiting.length === 1`? If two or more people are still waiting, they can always be matched with each other without anyone getting themselves. Trouble can only happen at the very end, with one person left, so that is the only moment the check needs to act.

**Step 4: Pick at random**

```js
const pool = safe.length ? safe : free;
if (!pool.length) throw new Error("No one is left to pick. Ask the organiser.");
const chosen = pool[Math.floor(Math.random() * pool.length)];
```

- `pool` is the list of safe choices. If the safety check ever removed everyone (this should not happen), it falls back to `free`.
- If the pool is empty, there is nobody left to pick and an error is shown (this is the "late person" case, explained below).
- `Math.random()` picks one person from the pool. The pick is random, never in list order.

**Step 5: Save the result**

```js
  tx.update(memRef, { picked: chosen.id });      // the spinner's own record gets the match
  tx.update(setRef, {
    taken: [...taken, chosen.id].sort(),         // chosen is now taken
    spun: [...spun, giverId].sort(),             // the spinner has now spun
  });
  return chosen;
});
```

- The match is saved **only** in the spinner's own record, which needs their name and password to open.
- `taken` and `spun` are sorted, so their order never shows who picked whom.

**Step 6: The wheel (just the show)**

```js
const arc = 360 / people.length;
const k = people.findIndex((p) => p.id === choice.id);
const jitter = (Math.random() - 0.5) * arc * 0.6;
wheel.style.transform = "rotate(" + (360 * 6 - k * arc + jitter) + "deg)";
```

- The wheel spins 6 full turns and stops on the segment of the person already chosen in Step 4. The wheel does not decide anything.

### Worked example (3 people)

People: **Ama, Kofi, Esi**. They spin in this order. Watch Spin 2, where the safety rule steps in.

| Spin | Who spins | Waiting | Free (before the safety check) | What the safety check does | Result |
| --- | --- | --- | --- | --- | --- |
| 1 | Ama | Kofi, Esi | Kofi, Esi | Two people are waiting, so both are safe | Random: Ama → **Kofi** |
| 2 | Kofi | Esi | Ama, Esi | If Kofi picked **Ama**, only Esi would be left, and Esi would have to pick Esi. **Ama is removed.** | Forced: Kofi → **Esi** |
| 3 | Esi | none | Ama | Nothing to check | Esi → **Ama** |

Final: Ama → Kofi → Esi → Ama. Everyone gives once and receives once. Without the safety rule, Kofi could have taken Ama and Esi would have been stuck with Esi.

### Frequently asked questions

**Does it work with an even or an odd number of people?**
Yes, with any number from 2 up (10, 11, 25...). It does not make pairs. Each person gives to one person and receives from one person, so the result is one loop, or several loops, of people. An odd number never leaves anyone out.

**Can someone get themselves?**
No. The line `p.id !== giverId` in Step 2 removes them from their own choices.

**Can someone be picked twice?**
No. The `taken` list in Step 2 removes anyone already picked.

**Can the last person to spin get stuck?**
No. The safety rule in Step 3 prevents it.

**Can two people pick each other?**
Yes, it can happen (Ama gets Kofi and Kofi gets Ama). Since the pick is random, this is normal in Secret Santa.

**Does the order of spinning matter?**
No. Anyone can spin first, and every choice stays random and valid.

**What is the minimum number of people?**
2. With 2, they give to each other. With 1 person there is nobody to give to. 3 or more is more fun.

**What if two people press Spin at the same moment?**
The transaction (Step 1) handles them one after the other with fresh data, so they can never take the same person.

### Adding someone late (after everyone has spun)

A **late person** is someone you add to a set after all the other people have already spun.

**Why it is a problem:** every other person is already `taken` (someone picked them), and everyone else has already given. The late person has nobody left to pick, and nobody picked them. They would see "No one is left to pick. Ask the organiser."

> [!TIP]
> Best habit: **add everyone first, then press "Make ACTIVE".**

**If you must add someone late:**

1. Add the new person as usual.
2. In the people table, press **Reset** next to **one** person who already spun (anyone).
3. Ask only those two people (the reset person and the new person) to log in and spin. It works in either order.
4. Everyone else keeps their results.

**What happens:** the reset person's old result is erased, and the safety rule makes them pick the new person. The new person then gets the reset person's old match. In short: reset person → new person → reset person's old match. The reset person's result changes, so tell them to spin again.

If you would rather not change anyone's result, create a new set instead.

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

## Admin Logins
### Admin email: o/tZ/5G8OAFACLCa/+elsgXoIXsGQnMM2QDxtb1qeE/sL+KUG1W/p/NnF5vOL8/N

### Admin Password: SOH13k1WZDEkL8KweroZSSnPpEtJb1TfvPYhxMQLyhg=
