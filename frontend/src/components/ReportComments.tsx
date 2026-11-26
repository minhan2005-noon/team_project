"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { fetchComments, postComment, removeComment, updateComment, type ReportComment } from "@/lib/reports";
import TimeAgo from "./TimeAgo";

interface Props {
  reportId: string;
  onNotice: (message: string) => void;
}

export default function ReportComments({ reportId, onNotice }: Props) {
  const [comments, setComments] = useState<ReportComment[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState("");
  const [edit, setEdit] = useState<{ id: string; content: string } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const content = edit ? edit.content : draft;
  const busy = saving || initialLoading || loadingOlder;

  useEffect(() => {
    let active = true;
    void fetchComments(reportId)
      .then((page) => {
        if (!active) return;
        setComments(page.comments);
        setNextCursor(page.nextCursor);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setInitialLoading(false);
      });
    return () => { active = false; };
  }, [reportId]);

  async function loadComments() {
    if (busy) return;
    setLoadingOlder(true);
    try {
      const page = await fetchComments(reportId, nextCursor ?? undefined);
      setComments((current) => {
        const currentIds = new Set(current.map((comment) => comment.id));
        return [...current, ...page.comments.filter((comment) => !currentIds.has(comment.id))];
      });
      setNextCursor(page.nextCursor);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function saveComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || busy) return;
    setSaving(true);
    try {
      if (edit) {
        const { comment } = await updateComment(reportId, edit.id, trimmed);
        setComments((current) => current.map((item) => item.id === comment.id ? comment : item));
        setEdit(null);
        onNotice("Đã sửa cập nhật hiện trường.");
      } else {
        const { comment } = await postComment(reportId, trimmed);
        setComments((current) => [comment, ...current]);
        setDraft("");
        onNotice("Đã gửi cập nhật hiện trường.");
      }
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Chưa lưu được bình luận.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteComment(commentId: string) {
    setSaving(true);
    try {
      await removeComment(reportId, commentId);
      setComments((current) => current.filter((item) => item.id !== commentId));
      if (edit?.id === commentId) setEdit(null);
      onNotice("Đã xóa bình luận.");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Chưa xóa được bình luận.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-xs font-bold text-ink">
        Cập nhật hiện trường ({comments.length}{nextCursor ? "+" : ""})
      </p>
      <form onSubmit={saveComment} className="mt-2 flex flex-wrap gap-1.5">
        <input
          ref={field}
          aria-label={edit ? "Sửa cập nhật hiện trường" : "Viết cập nhật hiện trường"}
          value={content}
          onChange={(event) => {
            const value = event.target.value;
            if (edit) setEdit({ ...edit, content: value });
            else setDraft(value);
          }}
          readOnly={saving}
          maxLength={500}
          placeholder="VD: Nước đã rút bớt, xe máy đi được…"
          className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs outline-none focus:border-brand"
        />
        <button
          type="submit"
          disabled={busy || !content.trim()}
          className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
        >
          {edit ? "Lưu" : "Gửi"}
        </button>
        {edit && (
          <button type="button" disabled={saving} onClick={() => setEdit(null)} className="text-xs text-muted underline">
            Hủy sửa
          </button>
        )}
      </form>
      {initialLoading && <p className="mt-2 text-[11px] text-muted">Đang tải bình luận…</p>}
      {loadFailed && <p role="status" className="mt-2 text-[11px] text-amber-400">Chưa tải được bình luận.</p>}
      {comments.length > 0 && (
        <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-cyan-300">{comment.authorName}</span>
                <span className="text-[10px] text-muted">
                  <TimeAgo date={comment.createdAt} />
                  {comment.isOwner && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEdit({ id: comment.id, content: comment.content });
                          field.current?.focus();
                        }}
                        className="ml-2 text-brand underline"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void deleteComment(comment.id)}
                        className="ml-2 text-red-400 underline"
                      >
                        Xóa
                      </button>
                    </>
                  )}
                </span>
              </div>
              <p className="mt-0.5 break-words text-ink">{comment.content}</p>
            </li>
          ))}
        </ul>
      )}
      {(nextCursor || loadFailed) && (
        <button type="button" disabled={busy} onClick={() => void loadComments()} className="mt-2 text-xs text-brand underline">
          {loadingOlder ? "Đang tải…" : loadFailed ? "Thử lại" : "Xem bình luận cũ hơn"}
        </button>
      )}
    </div>
  );
}
