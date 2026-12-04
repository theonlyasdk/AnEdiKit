import { RiExternalLinkLine, RiGithubLine } from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface AboutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AboutModal({ open, onOpenChange }: AboutModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <DialogTitle>AnEdiKit</DialogTitle>
            <Badge variant="secondary" className="font-mono text-xs">
              v0.7.0
            </Badge>
          </div>
          <DialogDescription>
            All-in-one desktop media toolkit for video, audio, image AI, and PDF workflows.
          </DialogDescription>
        </DialogHeader>

        <div className="divide-y rounded-lg border text-xs">
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-muted-foreground">Author</span>
            <span className="font-medium">theonlyasdk</span>
          </div>
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-muted-foreground">Runtime</span>
            <span className="font-medium">Tauri v2 · React 19 · TypeScript</span>
          </div>
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-muted-foreground">Engines</span>
            <span className="font-medium">FFmpeg · yt-dlp · Python AI · PyMuPDF</span>
          </div>
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-muted-foreground">License</span>
            <span className="font-medium">MIT</span>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <a
            href="https://github.com/theonlyasdk/AnEdiKit"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <RiGithubLine className="size-4" />
            <span>GitHub Repository</span>
            <RiExternalLinkLine className="size-3" />
          </a>
          <Button size="sm" variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
