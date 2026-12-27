# AB-053 — Delete articles in the manager

## Origin

Owner decision on December 26, 2026: the AideBlog manager
(admin panel) must allow deleting articles. Today an article
can be refused and archived, but not deleted from the panel.

## Scope

1. **Delete action:** in the article listing and in the
   article detail/edit screen, an admin-only delete action,
   available for an article in any status (draft, pending,
   published, refused).
2. **Confirmation:** deleting asks for explicit confirmation
   naming the article title before anything is removed.
   Cancelling keeps everything untouched.
3. **Cleanup:** deletion removes the article together with
   its comments and tag links. Tags themselves stay. If the
   article has a cover image stored by the blog, remove that
   file too; a missing file must not block the deletion.
4. **Permissions:** only the admin/owner role can delete.
   Author and moderator roles do not see the action, and the
   API does not gain a delete route in this block.
5. **Exact errors:** if deletion fails, the message says
   exactly what failed for that article, never a generic
   combined error.
6. **After deletion:** return to the article listing with
   the current filters preserved, and the deleted article no
   longer appears anywhere public (home, category, search,
   sitemap, FAQ base references if any).
7. **Audit every deletion in the manager:** check all
   existing delete actions in the AideBlog panel — users,
   categories, tags, FAQ questions/groups, comments and any
   other item that can be deleted — and confirm each one
   asks for explicit confirmation naming the item before
   executing. Where confirmation is missing or generic,
   bring it to the same standard as article deletion:
   confirmation names the item, cancelling deletes nothing,
   and the result/error message says exactly what happened
   to that item.

## Tests

1. Full suite green, recording the total.
2. Regression: admin deletes a draft, a published article
   and a refused article; comments and tag links go with
   them; cancelling the confirmation deletes nothing;
   author/moderator cannot delete.
3. Browser check: delete flow in the panel, listing and
   detail, with confirmation naming the title; every other
   delete action in the manager checked the same way, with
   the audit result recorded in the change record.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.
- No bulk deletion and no trash/restore in this block.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-053-delete-articles.md`.
