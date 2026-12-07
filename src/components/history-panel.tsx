"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { listChanges, type ChangeEntry } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { fr } from "@/messages/fr";

const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const who = (email: string) => (email.includes("@") ? email.split("@")[0].replace(/[._]/g, " ") : email);

export function HistoryPanel() {
  const [items, setItems] = useState<ChangeEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  async function load() {
    setFailed(false);
    try {
      setItems(await listChanges());
    } catch {
      setFailed(true);
    }
  }

  return (
    <Dialog onOpenChange={(o) => o && load()}>
      <DialogTrigger asChild>
        <Button id="app-header-history" type="button" variant="ghost" size="icon" aria-label={fr.history.title}>
          <History />
        </Button>
      </DialogTrigger>
      <DialogContent
        id="history-panel"
        className="top-0 right-0 left-auto flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-4 overflow-y-auto rounded-none rounded-l-xl p-6 sm:max-w-md data-open:slide-in-from-right data-open:zoom-in-100 data-closed:slide-out-to-right data-closed:zoom-out-100"
      >
        <DialogTitle className="text-lg font-semibold">{fr.history.title}</DialogTitle>
        <DialogDescription className="sr-only">{fr.history.title}</DialogDescription>
        {failed ? (
          <p className="text-sm text-destructive">{fr.history.error}</p>
        ) : items === null ? (
          <p className="text-sm text-muted-foreground">{fr.common.loading}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{fr.history.empty}</p>
        ) : (
          <ul className="space-y-3">
            {items.map((c) => (
              <li key={c.id} className="space-y-0.5 text-sm">
                <p>{c.text}</p>
                <p className="text-xs text-muted-foreground">{who(c.actor)} · {when.format(new Date(c.at))}</p>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
