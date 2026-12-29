import React, { createContext, useCallback, useContext, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import * as ContextMenuPrimitive from "@radix-ui/react-context-menu";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as SelectPrimitive from "@radix-ui/react-select";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Tag } from "@/types/assets";

/* ==================== Button ==================== */
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "danger-outline" | "warning";
  size?: "xs" | "sm" | "md" | "icon";
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "secondary",
      size = "sm",
      loading,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] border border-transparent shadow-xs",
      secondary:
        "bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-[var(--border)]",
      ghost:
        "bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-transparent",
      danger:
        "bg-[var(--danger)] text-white hover:opacity-90 border border-transparent",
      "danger-outline":
        "bg-[var(--danger-soft)] text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white border border-[var(--danger)]/35",
      warning:
        "bg-[var(--warning-soft)] text-[var(--warning)] hover:opacity-90 border border-[var(--warning)]/35",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      xs: "h-6 px-2 text-[11.5px] gap-1 rounded-md",
      sm: "h-7 px-2.5 text-xs gap-1.5 rounded-md",
      md: "h-8 px-3.5 text-xs gap-1.5 rounded-lg",
      icon: "h-7 w-7 p-0 rounded-md justify-center",
    };

    return (
      <button
        ref={ref}
        type={props.type ?? "button"}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 select-none whitespace-nowrap",
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      >
        {loading && (
          <span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" />
        )}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";

/* ==================== Input & TextArea ==================== */
export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "h-8 w-full rounded-md bg-[var(--bg-app)] border border-[var(--border)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] transition-colors disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const TextArea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "w-full rounded-md bg-[var(--bg-app)] border border-[var(--border)] px-2.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] transition-colors resize-y",
      className,
    )}
    {...props}
  />
));
TextArea.displayName = "TextArea";

/* ==================== Badge ==================== */
export function Badge({
  children,
  variant = "neutral",
  className,
}: {
  children: React.ReactNode;
  variant?: "neutral" | "accent" | "success" | "warning" | "danger";
  className?: string;
}) {
  const styles = {
    neutral:
      "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)]",
    accent:
      "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/25",
    success:
      "bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/30",
    warning:
      "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/30",
    danger:
      "bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium border leading-tight shrink-0 whitespace-nowrap",
        styles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ==================== Switch ==================== */
export function Switch({
  checked,
  onCheckedChange,
  disabled,
  size = "sm",
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: "xs" | "sm";
}) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className={cn(
        "relative inline-flex shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors disabled:opacity-50",
        checked ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]",
        size === "xs" ? "h-4 w-7" : "h-[18px] w-8",
      )}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block rounded-full bg-white shadow-sm transition-transform",
          size === "xs"
            ? checked
              ? "h-3 w-3 translate-x-3.5"
              : "h-3 w-3 translate-x-0.5"
            : checked
              ? "h-3.5 w-3.5 translate-x-4"
              : "h-3.5 w-3.5 translate-x-0.5",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

/* ==================== Checkbox ==================== */
export function Checkbox({
  checked,
  onCheckedChange,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <CheckboxPrimitive.Root
      checked={checked}
      onCheckedChange={(v) => onCheckedChange(v === true)}
      disabled={disabled}
      className={cn(
        "h-4 w-4 shrink-0 rounded border flex items-center justify-center transition-colors cursor-pointer",
        checked
          ? "bg-[var(--accent)] border-[var(--accent)] text-white"
          : "bg-[var(--bg-app)] border-[var(--border-strong)] hover:border-[var(--accent)]",
      )}
    >
      <CheckboxPrimitive.Indicator>
        <Check className="w-3 h-3 stroke-[2.8]" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

/* ==================== Tooltip (Radix Portal, never clipped) ==================== */
export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({
  content,
  children,
  side = "top",
}: {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
}) {
  if (!content) return <>{children}</>;
  return (
    <TooltipPrimitive.Root delayDuration={180}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="z-[100] rounded-md bg-[var(--bg-card)] border border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] shadow-lg select-none"
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/* ==================== Multi-TAG Color Dots with Hover Names ==================== */
export function TagDots({
  tagIds,
  tagsMap,
  size = 8,
}: {
  tagIds: string[];
  tagsMap: Map<string, Tag>;
  size?: number;
}) {
  const resolved = tagIds
    .map((id) => tagsMap.get(id))
    .filter((t): t is Tag => Boolean(t));

  if (resolved.length === 0) {
    return (
      <Tooltip content="未打标签">
        <span
          className="inline-block rounded-full border border-[var(--text-muted)]/50 cursor-help"
          style={{ width: size, height: size }}
        />
      </Tooltip>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      {resolved.map((tag) => (
        <Tooltip
          key={tag.id}
          content={
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: tag.color }}
              />
              <span>{tag.name}</span>
              {tag.description && (
                <span className="text-[var(--text-muted)] font-normal">
                  · {tag.description}
                </span>
              )}
            </span>
          }
        >
          <span
            className="inline-block rounded-full ring-1 ring-black/20 dark:ring-white/15 cursor-help transition-transform hover:scale-125"
            style={{ width: size, height: size, backgroundColor: tag.color }}
          />
        </Tooltip>
      ))}
    </span>
  );
}

/* ==================== Dialog & Slide-over Sheet ==================== */
export function ModalDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  maxWidth = "max-w-lg",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] rounded-xl bg-[var(--bg-card)] border border-[var(--border)] shadow-2xl flex flex-col max-h-[86vh] overflow-hidden outline-none",
            maxWidth,
          )}
        >
          <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-sm font-semibold text-[var(--text-primary)]">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="text-xs text-[var(--text-muted)] mt-0.5">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </DialogPrimitive.Close>
          </div>
          <div className="p-5 overflow-y-auto flex-1">{children}</div>
          {footer && (
            <div className="px-5 py-3 border-t border-[var(--border)] bg-[var(--bg-subtle)]/50 flex items-center justify-end gap-2 shrink-0">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function SlideSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  widthClass = "w-[740px] max-w-[92vw]",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed right-0 top-0 bottom-0 z-50 bg-[var(--bg-card)] border-l border-[var(--border)] shadow-2xl flex flex-col outline-none",
            widthClass,
          )}
        >
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-sm font-semibold text-[var(--text-primary)]">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="text-xs text-[var(--text-muted)] mt-0.5">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </DialogPrimitive.Close>
          </div>
          <div className="p-5 overflow-y-auto flex-1">{children}</div>
          {footer && (
            <div className="px-5 py-3 border-t border-[var(--border)] bg-[var(--bg-subtle)]/50 flex items-center justify-end gap-2 shrink-0">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ==================== Dropdown Menu ==================== */
export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownMenuTrigger = DropdownPrimitive.Trigger;

export function DropdownMenuContent({
  children,
  align = "end",
  className,
}: {
  children: React.ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
}) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content
        align={align}
        sideOffset={6}
        className={cn(
          "z-[80] min-w-[164px] rounded-lg bg-[var(--bg-card)] border border-[var(--border-strong)] p-1 shadow-xl outline-none",
          className,
        )}
      >
        {children}
      </DropdownPrimitive.Content>
    </DropdownPrimitive.Portal>
  );
}

export function DropdownMenuItem({
  children,
  onSelect,
  danger,
  disabled,
  className,
}: {
  children: React.ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <DropdownPrimitive.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs outline-none cursor-pointer select-none transition-colors data-[disabled]:opacity-45 data-[disabled]:pointer-events-none",
        danger
          ? "text-[var(--danger)] data-[highlighted]:bg-[var(--danger-soft)]"
          : "text-[var(--text-primary)] data-[highlighted]:bg-[var(--bg-hover)]",
        className,
      )}
    >
      {children}
    </DropdownPrimitive.Item>
  );
}

export function DropdownMenuSeparator() {
  return (
    <DropdownPrimitive.Separator className="h-px my-1 bg-[var(--border)]" />
  );
}

/* ==================== Context Menu (Right-click, unified with Dropdown) ==================== */
export const ContextMenu = ContextMenuPrimitive.Root;
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger;

export function ContextMenuContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content
        className={cn(
          "z-[95] min-w-[172px] rounded-lg bg-[var(--bg-card)] border border-[var(--border-strong)] p-1 shadow-xl outline-none",
          className,
        )}
      >
        {children}
      </ContextMenuPrimitive.Content>
    </ContextMenuPrimitive.Portal>
  );
}

export function ContextMenuItem({
  children,
  onSelect,
  danger,
  disabled,
  className,
}: {
  children: React.ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <ContextMenuPrimitive.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs outline-none cursor-pointer select-none transition-colors data-[disabled]:opacity-45 data-[disabled]:pointer-events-none",
        danger
          ? "text-[var(--danger)] data-[highlighted]:bg-[var(--danger-soft)]"
          : "text-[var(--text-primary)] data-[highlighted]:bg-[var(--bg-hover)]",
        className,
      )}
    >
      {children}
    </ContextMenuPrimitive.Item>
  );
}

export function ContextMenuSeparator() {
  return (
    <ContextMenuPrimitive.Separator className="h-px my-1 bg-[var(--border)]" />
  );
}

export function FieldLabel({
  children,
  required,
}: {
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1.5">
      {children}
      {required && <span className="text-[var(--danger)] ml-0.5">*</span>}
    </label>
  );
}

/* ==================== Select ==================== */
export function Select({
  value,
  onValueChange,
  options,
  placeholder = "请选择...",
  className,
}: {
  value: string;
  onValueChange: (val: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  className?: string;
}) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger
        className={cn(
          "h-8 w-full inline-flex items-center justify-between gap-2 rounded-md bg-[var(--bg-app)] border border-[var(--border)] px-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer",
          className,
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon>
          <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-[90] max-h-64 min-w-[var(--radix-select-trigger-width)] overflow-y-auto rounded-lg bg-[var(--bg-card)] border border-[var(--border-strong)] p-1 shadow-xl"
        >
          <SelectPrimitive.Viewport>
            {options.map((opt) => (
              <SelectPrimitive.Item
                key={opt.value}
                value={opt.value}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs text-[var(--text-primary)] outline-none cursor-pointer data-[highlighted]:bg-[var(--bg-hover)]"
              >
                <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/* ==================== Underline Tabs (Calm & High-Design) ==================== */
export const Tabs = TabsPrimitive.Root;

export function TabsList({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <TabsPrimitive.List
      className={cn(
        "inline-flex items-center gap-4 border-b border-transparent",
        className,
      )}
    >
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({
  value,
  children,
  className,
}: {
  value: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cn(
        "relative inline-flex items-center gap-1.5 pb-2 pt-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap data-[state=active]:text-[var(--text-primary)] after:content-[''] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[2px] after:rounded-full after:bg-transparent data-[state=active]:after:bg-[var(--accent)]",
        className,
      )}
    >
      {children}
    </TabsPrimitive.Trigger>
  );
}

export const TabsContent = TabsPrimitive.Content;

/* ==================== Confirm Dialog ==================== */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmText = "确认",
  cancelText = "取消",
  danger,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {cancelText}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            loading={busy}
            onClick={handleConfirm}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-xs text-[var(--text-secondary)] leading-relaxed m-0">
        {description}
      </p>
    </ModalDialog>
  );
}

/* ==================== Lightweight Toast System ==================== */
interface ToastItem {
  id: number;
  message: string;
  kind: "success" | "error" | "info";
}

interface ToastContextValue {
  notify: (message: string, kind?: "success" | "error" | "info") => void;
}

const ToastContext = createContext<ToastContextValue>({
  notify: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (message: string, kind: "success" | "error" | "info" = "success") => {
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev.slice(-4), { id, message, kind }]);
      window.setTimeout(
        () => {
          setItems((prev) => prev.filter((item) => item.id !== id));
        },
        kind === "error" ? 4000 : 2500,
      );
    },
    [],
  );

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[120] flex flex-col gap-2 pointer-events-none max-w-sm">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              "pointer-events-auto px-3.5 py-2.5 rounded-lg bg-[var(--bg-card)] border shadow-xl text-xs font-medium text-[var(--text-primary)] flex items-center gap-2",
              item.kind === "error"
                ? "border-[var(--danger)]"
                : item.kind === "success"
                  ? "border-[var(--success)]"
                  : "border-[var(--accent)]",
            )}
          >
            <span
              className={cn(
                "w-2 h-2 rounded-full shrink-0",
                item.kind === "error"
                  ? "bg-[var(--danger)]"
                  : item.kind === "success"
                    ? "bg-[var(--success)]"
                    : "bg-[var(--accent)]",
              )}
            />
            <span className="leading-snug">{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
