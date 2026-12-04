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
  const [showCli, setShowCli] = useState(true);

  const handleCopy = async () => {
    if (!commandText) return;
    try {
      await navigator.clipboard.writeText(commandText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore clipboard errors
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
            size="xs"
            onClick={() => setShowCli((s) => !s)}
          >
            <RiCodeLine data-icon="inline-start" />
            {showCli ? "Hide CLI" : "View CLI"}
          </Button>
          <Button
            variant={copied ? "secondary" : "outline"}
            size="xs"
            onClick={handleCopy}
            disabled={!commandText}
            title="Copy command to clipboard"
          >
            {copied ? (
              <>
                <RiCheckLine data-icon="inline-start" />
                Copied
              </>
            ) : (
              <>
                <RiFileCopyLine data-icon="inline-start" />
                Copy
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
