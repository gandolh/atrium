import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LatexCompileResult, LatexFile, LatexProject } from "@ebook-reader/shared";

import { useActiveProfileId } from "../lib/auth";
import {
  cancelLatexProject,
  compileLatexProject,
  createLatexFile,
  createLatexProject,
  deleteLatexFile,
  deleteLatexProject,
  fetchLatexCompileLog,
  fetchLatexFiles,
  fetchLatexFileText,
  fetchLatexPdf,
  fetchLatexProject,
  fetchLatexProjects,
  publishLatexProject,
  renameLatexFile,
  updateLatexProject,
  writeLatexFile,
  type LatexText,
} from "./latex-api";

const latexProjectsKey = (profileId: string | null) => ["latex-projects", profileId] as const;
const latexProjectKey = (profileId: string | null, id: string | undefined) => ["latex-project", profileId, id] as const;

export function useLatexProjects() {
  const profileId = useActiveProfileId();
  return useQuery({ queryKey: latexProjectsKey(profileId), queryFn: fetchLatexProjects });
}

export function latexCompileRunning(project: LatexProject | undefined): boolean {
  return project?.compileStatus === "running";
}

export function useLatexProject(id: string | undefined) {
  const profileId = useActiveProfileId();
  return useQuery({
    queryKey: latexProjectKey(profileId, id),
    queryFn: () => fetchLatexProject(id as string),
    enabled: Boolean(id),
    refetchInterval: (query) => (latexCompileRunning(query.state.data) ? 5_000 : false),
  });
}

export function useCreateLatexProject() {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    mutationFn: (title: string) => createLatexProject(title),
    onSuccess: () => void qc.invalidateQueries({ queryKey: latexProjectsKey(profileId) }),
  });
}

export function useUpdateLatexProject(id: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (fields: { title?: string; entrypoint?: string }) => updateLatexProject(id, fields),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: latexProjectsKey(profileId) });
      void qc.invalidateQueries({ queryKey: latexProjectKey(profileId, id) });
    },
  });
}

export function useDeleteLatexProject() {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (project: LatexProject) => deleteLatexProject(project.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: latexProjectsKey(profileId) }),
  });
}

const latexFilesKey = (profileId: string | null, projectId: string | undefined) =>
  ["latex-files", profileId, projectId] as const;
const latexFileKey = (profileId: string | null, projectId: string | undefined, path: string | null) =>
  ["latex-file", profileId, projectId, path] as const;

export function useLatexFiles(projectId: string | undefined) {
  const profileId = useActiveProfileId();
  return useQuery({
    queryKey: latexFilesKey(profileId, projectId),
    queryFn: () => fetchLatexFiles(projectId as string),
    enabled: Boolean(projectId),
  });
}

export function useLatexFileText(projectId: string | undefined, path: string | null) {
  const profileId = useActiveProfileId();
  return useQuery({
    queryKey: latexFileKey(profileId, projectId, path),
    queryFn: () => fetchLatexFileText(projectId as string, path as string),
    enabled: Boolean(projectId) && Boolean(path),
    gcTime: 5 * 60_000,
    retry: false,
  });
}

export function useWriteLatexFile(projectId: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    // The text on the screen is saved by itself, so without a network it waits for one.
    networkMode: "online",
    mutationFn: (save: { path: string; content: string; madeFrom: string | null | undefined }) =>
      writeLatexFile(projectId, save.path, save.content, save.madeFrom),
    onSuccess: async (answer, { path, content }) => {
      // A read that started before this save would put the older text back.
      await qc.cancelQueries({ queryKey: latexFileKey(profileId, projectId, path) });
      if (!answer.ok) {
        if (answer.theirs) qc.setQueryData<LatexText>(latexFileKey(profileId, projectId, path), answer.theirs);
        return;
      }
      const { file, version } = answer;
      qc.setQueryData<LatexText>(latexFileKey(profileId, projectId, file.path), { text: content, version });
      if (path !== file.path) {
        qc.setQueryData<LatexText>(latexFileKey(profileId, projectId, path), { text: content, version });
      }

      const key = latexFilesKey(profileId, projectId);
      const current = qc.getQueryData<LatexFile[]>(key);
      if (!current || !current.some((f) => f.path === file.path)) {
        void qc.invalidateQueries({ queryKey: key });
        return;
      }
      qc.setQueryData<LatexFile[]>(
        key,
        current.map((f) => (f.path === file.path ? file : f)),
      );
    },
  });
}

export function useCreateLatexFile(projectId: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (path: string) => createLatexFile(projectId, path),
    onSuccess: ({ file, version }) => {
      qc.setQueryData<LatexText>(latexFileKey(profileId, projectId, file.path), { text: "", version });
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: latexFilesKey(profileId, projectId) }),
  });
}

export function useRenameLatexFile(projectId: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: ({ from, to }: { from: string; to: string }) => renameLatexFile(projectId, from, to),
    onSuccess: (file, { from }) => {
      const fromKey = latexFileKey(profileId, projectId, from);
      const text = qc.getQueryData<LatexText>(fromKey);
      qc.removeQueries({ queryKey: fromKey });
      if (text !== undefined) {
        qc.setQueryData<LatexText>(latexFileKey(profileId, projectId, file.path), text);
      }
      void qc.invalidateQueries({ queryKey: latexFilesKey(profileId, projectId) });
      void qc.invalidateQueries({ queryKey: latexProjectKey(profileId, projectId) });
      void qc.invalidateQueries({ queryKey: latexProjectsKey(profileId) });
    },
  });
}

export function useDeleteLatexFile(projectId: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (path: string) => deleteLatexFile(projectId, path),
    onSuccess: (_void, path) => {
      qc.removeQueries({ queryKey: latexFileKey(profileId, projectId, path) });
      void qc.invalidateQueries({ queryKey: latexFilesKey(profileId, projectId) });
      void qc.invalidateQueries({ queryKey: latexProjectsKey(profileId) });
    },
  });
}

const latexLogKey = (profileId: string | null, projectId: string | undefined) =>
  ["latex-log", profileId, projectId] as const;
const latexPdfKey = (profileId: string | null, projectId: string | undefined) =>
  ["latex-pdf", profileId, projectId] as const;

export function useLatexCompileLog(projectId: string | undefined) {
  const profileId = useActiveProfileId();
  return useQuery({
    queryKey: latexLogKey(profileId, projectId),
    queryFn: () => fetchLatexCompileLog(projectId as string),
    enabled: Boolean(projectId),
    retry: false,
  });
}

export function useLatexPdf(projectId: string | undefined) {
  const profileId = useActiveProfileId();
  return useQuery({
    queryKey: latexPdfKey(profileId, projectId),
    queryFn: () => fetchLatexPdf(projectId as string),
    enabled: Boolean(projectId),
    retry: false,
    gcTime: 5 * 60_000,
  });
}

export function useCompileLatexProject(projectId: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: () => compileLatexProject(projectId),
    onSuccess: (result) => {
      qc.setQueryData<LatexCompileResult>(latexLogKey(profileId, projectId), result);
      void qc.invalidateQueries({ queryKey: latexProjectKey(profileId, projectId) });
      void qc.invalidateQueries({ queryKey: latexProjectsKey(profileId) });
      if (result.status === "ready") {
        void qc.invalidateQueries({ queryKey: latexPdfKey(profileId, projectId) });
      }
    },
  });
}

export function useCancelLatexProject(projectId: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: () => cancelLatexProject(projectId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: latexLogKey(profileId, projectId) });
      void qc.invalidateQueries({ queryKey: latexProjectKey(profileId, projectId) });
      void qc.invalidateQueries({ queryKey: latexProjectsKey(profileId) });
    },
  });
}

export function usePublishLatexProject(projectId: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: () => publishLatexProject(projectId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: latexProjectKey(profileId, projectId) });
      void qc.invalidateQueries({ queryKey: latexProjectsKey(profileId) });
      void qc.invalidateQueries({ queryKey: ["library"] });
    },
  });
}
