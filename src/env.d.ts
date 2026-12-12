declare namespace App {
  interface Locals {
    /** Signed-in Discord user on dashboard routes (set by the middleware). */
    user?: import('./lib/dashboard/session').SessionUser;
    /** Bot owner, decided by the bot from the user ID in the middleware. Never taken from the browser. */
    owner?: boolean;
  }
}
