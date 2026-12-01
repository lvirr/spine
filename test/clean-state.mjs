import fs from 'node:fs';
import path from 'node:path';

// The local prototype's data.json is mutable: publishing a page, enabling the
// demo Pro flag or uploading assets all persist into it. Tests boot isolated
// servers from a clean, free-tier snapshot so local activity cannot change
// what the suite expects. Mail/bookings/invoice seed data is left intact.
export function cleanSeed(ROOT) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
  data.apps = [];
  data.assets = [];
  // Tests exercise workspace scoping, so pair the member's default workspace
  // with one deterministic fixture client (no demo brands in the app itself).
  data.workspaces = [
    { slug: 'lucianvirtic_pages', name: "lucianvirtic's Pages" },
    { slug: 'beta_client', name: 'Beta Client' }
  ];
  data.active = 'lucianvirtic_pages';
  delete data.memberPlan;
  data.member = {
    email: 'lucian.virtic@gmail.com',
    username: 'lucianvirtic',
    createdAt: new Date().toISOString(),
    usernameEditedAt: null
  };
  return data;
}

export function copyCleanSeed(ROOT, dir) {
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(cleanSeed(ROOT), null, 2));
}
