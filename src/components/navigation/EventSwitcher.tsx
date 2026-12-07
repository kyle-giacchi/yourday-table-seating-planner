import { CalendarDays, Check, ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAppData } from '@/contexts/AppDataContext';
import { useToast } from '@/hooks/use-toast';
import { STARTING_TEMPLATES } from '@/services/templates';

const askName = (message: string, initial: string) => {
  const name = window.prompt(message, initial)?.trim();
  return name ? name.slice(0, 60) : null;
};

/** Lists events, switches, creates (blank or from a template), renames and deletes. */
export const EventSwitcher = () => {
  const { events, activeEventId, switchEvent, createEvent, renameEvent, deleteEvent } =
    useAppData();
  const { toast } = useToast();
  const active = events.find((e) => e.id === activeEventId);

  const failed = (verb: string) =>
    toast({
      title: `Couldn't ${verb} the event`,
      description: 'Browser storage is full or blocked.',
      variant: 'destructive',
    });

  const handleCreate = (templateId?: string) => {
    const name = askName('Name for the new event', `Event ${events.length + 1}`);
    if (!name) return;
    if (
      !createEvent(
        name,
        STARTING_TEMPLATES.find((t) => t.id === templateId),
      )
    ) {
      failed('create');
    }
  };

  const handleRename = () => {
    const name = active && askName('Rename event', active.name);
    if (name && !renameEvent(activeEventId, name)) failed('rename');
  };

  const handleDelete = () => {
    if (!active) return;
    if (!window.confirm(`Delete "${active.name}"? Its tables, guests and layout are removed.`)) {
      return;
    }
    if (!deleteEvent(activeEventId)) {
      failed('delete');
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Switch event"
          className="text-muted-foreground hover:bg-primary/10 hover:text-primary max-w-44 gap-1.5"
        >
          <CalendarDays className="h-4 w-4 shrink-0" />
          <span className="truncate">{active?.name ?? 'Event'}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Events</DropdownMenuLabel>
        {events.map((e) => (
          <DropdownMenuItem key={e.id} className="cursor-pointer" onClick={() => switchEvent(e.id)}>
            <Check className={`mr-2 h-4 w-4 ${e.id === activeEventId ? '' : 'invisible'}`} />
            <span className="truncate">{e.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer" onClick={() => handleCreate()}>
          <Plus className="mr-2 h-4 w-4" />
          New blank event
        </DropdownMenuItem>
        {STARTING_TEMPLATES.map((t) => (
          <DropdownMenuItem
            key={t.id}
            className="cursor-pointer"
            onClick={() => handleCreate(t.id)}
          >
            <Plus className="mr-2 h-4 w-4" />
            New: {t.name}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer" onClick={handleRename}>
          <Pencil className="mr-2 h-4 w-4" />
          Rename this event
        </DropdownMenuItem>
        <DropdownMenuItem
          className="text-destructive focus:text-destructive cursor-pointer"
          disabled={events.length <= 1}
          onClick={handleDelete}
        >
          <Trash2 className="mr-2 h-4 w-4" />
          Delete this event
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
