import { useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiPlayFill } from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputField } from "@/components/ui/FormControls";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { STORAGE_KEYS } from "@core/storage.js";

interface UserKit {
  id: string;
  name: string;
  description?: string;
  script?: string;
}

interface KitWorkspaceViewProps {
  kitId: string;
}

function loadKits(): UserKit[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER_KITS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveKits(kits: UserKit[]) {
  try {
    localStorage.setItem(STORAGE_KEYS.USER_KITS, JSON.stringify(kits));
  } catch {
    // ignore
  }
}

export function KitWorkspaceView({ kitId }: KitWorkspaceViewProps) {
  const [kits, setKits] = useState<UserKit[]>(() => loadKits());
  const [selectedId, setSelectedId] = useState<string>(
    () => kits.find((k) => k.id === kitId)?.id ?? kits[0]?.id ?? "",
  );
  const [outputLog, setOutputLog] = useState<string>("");

  const activeKit = kits.find((k) => k.id === selectedId) ?? null;

  const updateActiveKit = (patch: Partial<UserKit>) => {
    if (!activeKit) return;
    const next = kits.map((k) => (k.id === activeKit.id ? { ...k, ...patch } : k));
    setKits(next);
    saveKits(next);
  };

  const handleCreate = () => {
    const newKit: UserKit = {
      id: `kit_${Date.now()}`,
      name: `Custom Kit ${kits.length + 1}`,
      description: "Custom JavaScript workflow",
      script: 'return "Hello from AnEdiKit User Kit!";',
    };
    const next = [...kits, newKit];
    setKits(next);
    saveKits(next);
    setSelectedId(newKit.id);
  };

  const handleDelete = (id: string) => {
    const next = kits.filter((k) => k.id !== id);
    setKits(next);
    saveKits(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? "");
  };

  const handleRun = () => {
    if (!activeKit?.script) return;
    try {
      const fn = new Function(activeKit.script);
      const res = fn();
      setOutputLog(String(res ?? "Executed successfully."));
    } catch (err) {
      setOutputLog(`Error: ${String(err)}`);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Saved User Kits
          </span>
          <Badge variant="secondary">{kits.length}</Badge>
        </div>
        <Button size="sm" onClick={handleCreate}>
          <RiAddLine data-icon="inline-start" />
          New Kit
        </Button>
      </div>

      {kits.length > 0 && (
        <div className="divide-y rounded-md border">
          {kits.map((k) => (
            <div
              key={k.id}
              className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setSelectedId(k.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left font-medium hover:text-primary"
              >
                <span className="truncate">{k.name}</span>
                {k.id === selectedId && <Badge variant="outline">Active</Badge>}
              </button>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => handleDelete(k.id)}
                title="Delete kit"
              >
                <RiDeleteBinLine />
              </Button>
            </div>
          ))}
        </div>
      )}

      {activeKit && (
        <>
          <Separator />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <InputField
              id="kit-name"
              label="Kit Name"
              value={activeKit.name}
              onChange={(v) => updateActiveKit({ name: v })}
            />
            <InputField
              id="kit-desc"
              label="Description"
              value={activeKit.description ?? ""}
              onChange={(v) => updateActiveKit({ description: v })}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Script
              </span>
              <Button size="sm" onClick={handleRun}>
                <RiPlayFill data-icon="inline-start" />
                Run Script
              </Button>
            </div>
            <Textarea
              rows={6}
              value={activeKit.script ?? ""}
              onChange={(e) => updateActiveKit({ script: e.target.value })}
              className="font-mono text-xs"
            />
          </div>

          {outputLog && (
            <div className="rounded-md border bg-muted/30 p-2.5 font-mono text-xs">
              {outputLog}
            </div>
          )}
        </>
      )}
    </div>
  );
}
