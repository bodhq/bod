import type { StudentLiveRead } from "@bod/api-client";

import { isUncertainCommandError } from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";

import { useActivityActions } from "../../api";

export function useLiveAnswer(state: StudentLiveRead | undefined) {
  const actions = useActivityActions();
  const sending = useRef(false);
  const mutation = useMutation({
    retry: false,
    mutationFn: ({ answer, index, id }: { answer: string; index: number; id: string }) =>
      actions.answer(id, { question_index: index, answer }),
    onSettled: () => {
      sending.current = false;
    },
  });
  const current =
    mutation.variables?.index === state?.question_index && mutation.variables?.id === state?.id;
  const previous = current ? mutation.variables?.answer : undefined;
  const accepted = state?.own_answer ?? (mutation.isSuccess ? previous : undefined);
  const uncertain = current && mutation.isError && isUncertainCommandError(mutation.error);
  function submit(answer: string) {
    if (
      state?.status !== "open" ||
      accepted != null ||
      sending.current ||
      !state.question_closes_at ||
      !(Date.parse(state.question_closes_at) > Date.now()) ||
      (uncertain && answer !== previous)
    )
      return;
    sending.current = true;
    mutation.mutate({ answer, index: state.question_index, id: state.id });
  }
  return {
    accepted,
    pending: mutation.isPending,
    selected: previous,
    uncertain,
    error: current ? mutation.error : null,
    submit,
  };
}
