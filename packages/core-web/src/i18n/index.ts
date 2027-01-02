import * as access from "./access";
import * as account from "./account";
import * as auth from "./auth";
import { mergeMessages } from "./catalog";
import * as common from "./common";
import * as copy from "./copy";
import * as emoji from "./emoji";
import * as errors from "./errors";
import * as media from "./media";
import * as notifications from "./notifications";
import * as questions from "./questions";
import * as records from "./records";
import * as shell from "./shell";
import * as system from "./system";
import * as time from "./time";

export const coreMessages = mergeMessages(
  access,
  account,
  auth,
  common,
  copy,
  emoji,
  errors,
  media,
  notifications,
  questions,
  records,
  shell,
  system,
  time,
);

export const { cs, en } = coreMessages;
