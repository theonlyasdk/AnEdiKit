import { memo, useState } from "react";
import { RiCheckLine, RiCodeLine, RiFileCopyLine } from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface CommandPreviewBarProps {
  commandText: string;
  summaryParts?: string[];
}

export const CommandPreviewBar = memo(function CommandPreviewBar({
  commandText,
  summaryParts = [],
}: CommandPreviewBarProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [showCli, setShowCli] = useState(true);

  const handleCopy = async () => {
    if (!commandText) return;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(commandText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopyError("Clipboard unavailable");
      setTimeout(() => setCopyError(null), 2400);
    }
  };

  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Output Summary
          </span>
          {summaryParts.filter(Boolean).map((part, idx) => (
            <Badge key={`${part}-${idx}`} variant="secondary" className="text-[11px]">
              {part}
            </Badge>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant={showCli ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setShowCli((s) => !s)}
          >
            <RiCodeLine data-icon="inline-start" className="size-4" />
            {showCli ? "Hide CLI" : "View CLI"}
          </Button>
          <Button
            variant={copied ? "secondary" : "outline"}
            size="sm"
            onClick={handleCopy}
            disabled={!commandText}
            title="Copy command to clipboard"
          >
            {copied ? (
              <>
                <RiCheckLine data-icon="inline-start" className="size-4" />
                Copied
              </>
            ) : (
              <>
                <RiFileCopyLine data-icon="inline-start" className="size-4" />
                {copyError ? copyError : "Copy"}
              </>
            )}
          </Button>
        </div>
      </div>
      {showCli && (
        <Textarea
          readOnly
          rows={3}
          value={commandText || "Select inputs and parameters to preview command"}
          className="min-h-14 resize-y font-mono text-xs leading-relaxed text-muted-foreground"
        />
      )}
    </section>
  );
});
