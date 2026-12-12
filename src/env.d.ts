declare namespace App {
  interface Locals {
    /** Signed-in Discord user on dashboard routes (set by the middleware). */
    user?: import('./lib/dashboard/session').SessionUser;
  }
}
