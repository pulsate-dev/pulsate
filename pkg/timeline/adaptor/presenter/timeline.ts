import { Option } from '@mikuroxina/mini-fn';

import type { Account } from '../../../accounts/model/account.ts';
import type { Medium } from '../../../drive/model/medium.ts';
import type { Note, NoteID } from '../../../notes/model/note.ts';
import type { Reaction } from '../../../notes/model/reaction.ts';
import type { RenoteStatus } from '../../../notes/model/renoteStatus.ts';
import { findRenoteStatusByNoteID } from '../../../notes/model/renoteStatus.ts';

export interface NoteWithAdditionalData {
  note: Note;
  author: Account;
  header: string;
  avatar: string;
  followCount: {
    followed: number;
    following: number;
  };
  reactions: readonly Reaction[];
  attachments: readonly Medium[];
}

const presentNote = ({
  note,
  author,
  header,
  avatar,
  followCount,
  reactions,
  attachments,
}: NoteWithAdditionalData) => ({
  id: note.getID(),
  content: note.getContent(),
  contents_warning_comment: note.getCwComment(),
  visibility: note.getVisibility(),
  created_at: note.getCreatedAt().toUTCString(),
  original_note_id: Option.unwrapOr<NoteID | undefined>(undefined)(
    note.getOriginalNoteID(),
  ),
  reactions: reactions.map((reaction) => ({
    emoji: reaction.getEmoji(),
    reacted_by: reaction.getAccountID(),
  })),
  attachment_files: attachments.map((file) => ({
    id: file.getId(),
    name: file.getName(),
    author_id: file.getAuthorId(),
    hash: file.getHash(),
    mime: file.getMime(),
    nsfw: file.isNsfw(),
    url: Option.unwrapOr('')(file.getUrl()),
    thumbnail: Option.unwrapOr('')(file.getThumbnailUrl()),
  })),
  author: {
    id: author.getID(),
    name: author.getName(),
    display_name: author.getNickname(),
    bio: author.getBio(),
    avatar,
    header,
    followed_count: followCount.followed,
    following_count: followCount.following,
  },
});

export class TimelinePresenter {
  presentNotes(
    data: readonly NoteWithAdditionalData[],
    renoteStatuses: readonly RenoteStatus[],
  ) {
    return data.map((v) => ({
      ...presentNote(v),
      renoted:
        renoteStatuses
          .find(findRenoteStatusByNoteID(v.note.getID()))
          ?.getIsRenoted() ?? false,
    }));
  }
}
