import { createFileRoute } from '@tanstack/react-router';
import { cn } from '@mitome/ui/lib/utils';
import { useTheme, type ThemeChoice } from '@mitome/ui/hooks/use-theme';
import { Page, PageHeader, Section } from '@/components/page';
import { THEME_OPTIONS } from '@/components/shell/theme-menu';
import { DomainSection } from '@/features/account/domain-section';
import { WebhooksSection } from '@/features/account/webhooks-section';
import { TeamSection } from '@/features/account/team-section';
import { ListsSection } from '@/features/account/lists-section';
import { PasskeysSection } from '@/features/account/passkeys-section';
import { ConnectedAppsSection } from '@/features/account/connected-apps-section';
import { WorkspaceSection } from '@/features/account/workspace-section';
import { EmailSection } from '@/features/account/email-section';

export const Route = createFileRoute('/_app/settings')({
  staticData: { title: 'Settings' },
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <Page>
      <PageHeader title="Settings" />
      <Section title="Workspace" id="workspace" description="Where your forms, team and keys live.">
        <WorkspaceSection />
      </Section>
      <Section title="Appearance" description="How Mitome looks on this device. Your forms use their own theme.">
        <ThemePicker />
      </Section>
      <Section title="Email" id="email" description="What reaches your inbox from Mitome.">
        <EmailSection />
      </Section>
      <Section title="Passkeys" description="Sign in with your face, fingerprint or a security key instead of an email link.">
        <PasskeysSection />
      </Section>
      <Section title="Team" id="team" description="Everyone here can build forms and read their answers. Each person’s own key opens answers; Mitome can’t.">
        <TeamSection />
      </Section>
      <Section title="Lists" id="lists" description="Emails, handles or wallets for “on my list” checks. Only salted hashes leave your browser.">
        <ListsSection />
      </Section>
      <Section title="Verified domain" description="Prove your workspace owns a domain, and your forms show “Published by” it. People answering see who runs the form.">
        <DomainSection />
      </Section>
      <Section title="AI agents" id="agents" description="Let Claude, ChatGPT or Cursor build and publish forms for you. They never see answers: those stay sealed to your team’s keys.">
        <ConnectedAppsSection />
      </Section>
      <Section title="Webhooks" description="Mitome posts each recorded answer to your server, still sealed and signed. Only your team’s keys can open it.">
        <WebhooksSection />
      </Section>
    </Page>
  );
}

function ThemePicker() {
  const { theme, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3">
      {THEME_OPTIONS.map((o) => {
        const selected = theme === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setTheme(o.value)}
            className={cn(
              'group flex flex-col gap-2 rounded-xl text-left outline-none',
              'focus-visible:ring-3 focus-visible:ring-ring/50',
            )}
          >
            <ThemePreview choice={o.value} selected={selected} />
            <span className={cn('flex items-center gap-1.5 text-sm', selected ? 'font-medium' : 'text-muted-foreground')}>
              <o.icon className="size-3.5" />
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A tiny window in each theme's colours; "System" shows both halves. */
function ThemePreview({ choice, selected }: { choice: ThemeChoice; selected: boolean }) {
  const pane = (dark: boolean) => (
    <div className={cn('flex h-full flex-1 gap-1.5 p-2', dark ? 'bg-black' : 'bg-[#fafafa]')}>
      <div className="flex w-1/4 flex-col gap-1 pt-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className={cn('h-1 rounded-full', dark ? 'bg-[#2e2e2e]' : 'bg-[#e6e6e6]')} />
        ))}
      </div>
      <div className={cn('flex-1 rounded-md p-1.5', dark ? 'bg-[#0a0a0a] ring-1 ring-[#2e2e2e]' : 'bg-white ring-1 ring-black/8')}>
        <div className={cn('h-1.5 w-1/2 rounded-full', dark ? 'bg-[#ededed]' : 'bg-[#171717]')} />
        <div className={cn('mt-1.5 h-1 w-3/4 rounded-full', dark ? 'bg-[#2e2e2e]' : 'bg-[#ebebeb]')} />
        <div className={cn('mt-1 h-1 w-2/3 rounded-full', dark ? 'bg-[#2e2e2e]' : 'bg-[#ebebeb]')} />
      </div>
    </div>
  );
  return (
    <div
      className={cn(
        'flex aspect-[16/10] overflow-hidden rounded-xl ring-1 transition-shadow',
        selected ? 'ring-2 ring-foreground' : 'ring-border group-hover:ring-border-strong',
      )}
    >
      {choice === 'system' ? (
        <>
          {pane(false)}
          {pane(true)}
        </>
      ) : (
        pane(choice === 'dark')
      )}
    </div>
  );
}
