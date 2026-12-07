import { toast } from "sonner";
import * as actions from "@/app/actions";
import { fr } from "@/messages/fr";

/** Returned by a guarded server action when it failed (an error toast has already been shown). */
export const FAILED = Symbol("failed");

function guarded<A extends unknown[], R>(fn: (...a: A) => Promise<R>) {
  return async (...a: A): Promise<R | typeof FAILED> => {
    try {
      return await fn(...a);
    } catch {
      toast.error(fr.common.saveFailed);
      return FAILED;
    }
  };
}

export const safe = {
  addBudgetLine: guarded(actions.addBudgetLine),
  deleteBudgetLine: guarded(actions.deleteBudgetLine),
  moveBudgetLine: guarded(actions.moveBudgetLine),
  renameBudgetLine: guarded(actions.renameBudgetLine),
  restoreBudgetLines: guarded(actions.restoreBudgetLines),
  updateBudgetForecast: guarded(actions.updateBudgetForecast),
  updateBudgetSpent: guarded(actions.updateBudgetSpent),
  addBudgetDetail: guarded(actions.addBudgetDetail),
  updateBudgetDetail: guarded(actions.updateBudgetDetail),
  deleteBudgetDetail: guarded(actions.deleteBudgetDetail),
  restoreBudgetDetail: guarded(actions.restoreBudgetDetail),
  addIntervenant: guarded(actions.addIntervenant),
  deleteIntervenant: guarded(actions.deleteIntervenant),
  restoreIntervenant: guarded(actions.restoreIntervenant),
  moveIntervenant: guarded(actions.moveIntervenant),
  renameIntervenant: guarded(actions.renameIntervenant),
  updateIntervenant: guarded(actions.updateIntervenant),
};
