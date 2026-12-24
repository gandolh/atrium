import { present } from "../lib/present.js";
import { knex } from "./knex.js";
import {
  appendDocumentVersion,
  countOtherDocumentVersions,
  deleteDocumentVersion,
  getLatestDocumentVersion,
  setLatexPublishedBook,
  type DocumentVersionRow,
} from "./latex-store.js";
import { getBook, insertBook, updatePublishedBook } from "./library-store.js";
import type { BookRow, NewBookRow } from "./library-types.js";
import { getProfileProgress, resetProgressOnVersion, type ProfileProgressRow } from "./profiles-store.js";

export interface SavedVersion {
  version: DocumentVersionRow;
  book: BookRow;
  /** Where the caller is in the book once the save is in. */
  place: ProfileProgressRow | undefined;
}

class LinkedElsewhere extends Error {}

/**
 * Every row of a save to the gallery, or none: the book and the project's link to it on a first save, the version, the
 * book's title and size, and the readers' places in the version before, which end. "raced" when another save linked
 * the project to its own book first.
 */
export async function savePublishedVersion(save: {
  versionId: string;
  bookId: string;
  newBook: NewBookRow | undefined;
  projectId: string;
  profileId: string;
  title: string;
  sizeBytes: number;
  now: string;
}): Promise<SavedVersion | "raced"> {
  const { versionId, bookId, newBook, projectId, profileId, title, sizeBytes, now } = save;
  try {
    return await knex.transaction(async (trx) => {
      if (newBook !== undefined) {
        await insertBook(newBook, trx);
        if (!(await setLatexPublishedBook(projectId, bookId, trx))) throw new LinkedElsewhere();
      }
      const superseded = await getLatestDocumentVersion(bookId, trx);
      const version = await appendDocumentVersion(versionId, bookId, now, trx);
      await updatePublishedBook(bookId, title, sizeBytes, trx);
      if (superseded) await resetProgressOnVersion(bookId, superseded.id, trx);
      return {
        version,
        book: present(await getBook(bookId, trx), "the book just published"),
        place: await getProfileProgress(profileId, bookId, trx),
      };
    });
  } catch (err) {
    if (err instanceof LinkedElsewhere) return "raced";
    throw err;
  }
}

/**
 * Deletes a version's row and ends the places in it. False, and nothing is deleted, when the book has no other version:
 * the count is part of the transaction, so of two deletes at the same moment the second one sees what the first one left.
 */
export async function deleteOneOfSeveralVersions({ id, book_id: bookId }: DocumentVersionRow): Promise<boolean> {
  return knex.transaction(async (trx) => {
    if ((await countOtherDocumentVersions(bookId, id, trx)) === 0) return false;
    // Once the version is gone a place no longer says which one it was in, and its page would count in another.
    await resetProgressOnVersion(bookId, id, trx);
    await deleteDocumentVersion(id, trx);
    return true;
  });
}
