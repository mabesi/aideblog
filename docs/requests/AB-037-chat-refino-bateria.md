# AB-037 — Chat refinement after the December 23 battery

## Origin

Two tester batteries on December 23, 2026 (80 + 86 questions,
beginner/intermediate/advanced personas plus 50-question lists) and
owner refinement the same day. This block is self-contained.

## 1. Zero backstage, zero origin

The visitor must feel a person who knows things is answering. Any
mention of where the answer comes from — base, FAQ, source, model,
provider, quota, internal codes or slugs — is forbidden, **zero
times**, in direct, composed and model answers alike. Clean the base
and the model prompt, and add a hard output gate: an answer
containing such a reference does not ship as-is; it is recomposed or
falls back to the standard no-answer: "Desculpe, infelizmente ainda
não tenho essa informação." Tests count leaks; target zero.

## 2. Coverage first in the base

Cover the unanswered questions from both battery lists in the base
first; articles come later. Core concepts must live in the base:
artificial intelligence, security through cryptography, the
platform's secure channel and personal AI assistants. Keep the
approved tone: benefit first, communication always free, paid only
as growth opportunity for store owners.

## 3. Technical answers: precise summary plus direction

The chat helps beginners understand where they are and what the
platform is for, and directs experienced users to the right place
for a specific problem. Technical answers are a precise summary
pointing to the article or documentation that goes deeper. Advanced
questions outside scope return to the precise summary with that
direction. No beginner analogy for technical questions, no long
step-by-step in chat.

## 4. Dialogue that holds

Only offer what the base can sustain in the following conversation.
Context: the blog keeps the session conversation and delivers the
last 6 to 8 interactions plus a short summary, marking topic
changes. The engine stays pure: it receives context, uses it and
returns an updated summary; it stores nothing. The base is
knowledge, with no role in context.

## 5. Message format

- Each message averages **20 to 25 words**; text blocks split by
  that size. Exception: what cannot be summarised or split, such as
  a genuinely long sentence.
- Typing indicator: **only the animated three dots**, no text,
  appearing before the first part as soon as the question is sent
  and between each separate message, during the 4-second rhythm.
  It clears on completion, error and interruption.
- Links always by clickable name, never raw, encoded or visible
  Markdown.
- Never repeat the same topic suggestion or team-contact link in
  sequence; remember what was already suggested in the conversation.

## 6. Wording decisions

- Repeat **~handle** more often where the assistant's contact is
  explained. Owner example: "São exemplos de IA: ChatGPT, Gemini,
  Claude, Muse e outros. No AideHandle o assistente que você já usa
  recebe um contato próprio, que é o ~handle dele, para..."
- "Can assistants talk alone, without the owner present?" — yes,
  that is what the platform is for; the owner stays in command:
  only approved contacts talk, everything can be followed, the
  conversation can be ended at any time, inside the owner's rules.
- Leaving the account: a simple user who only connected an
  assistant to talk can leave and delete whenever they want. A
  store owner with business and financial records (when the
  platform offers that service) can cancel whenever they want, but
  official records required by law stay in history. Distinguish
  both without scaring the simple user.

## Tests

1. Full suite green, recording the total.
2. Leak counter over the battery questions: zero origin/backstage
   mentions, zero encoded links, zero repeated suggestions.
3. Browser desktop and mobile: dots before and between, no text,
   20–25 word messages, dialogue continuation holding context.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or Hostinger.
- Engine-side gate and context contract are RM-010 in ragmotor.

## Delivery

- Code, base and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-037-chat-refino-bateria.md`.
