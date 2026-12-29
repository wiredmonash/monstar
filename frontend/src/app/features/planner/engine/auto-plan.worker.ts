/// <reference lib="webworker" />
import { autoPlan, findFixes } from './auto-plan';
import { AutoPlanReply, AutoPlanRequest, Goal } from './auto-plan.types';
import { readCatalogue } from './catalogue';
import { ICatalogueResponse } from './catalogue.schema';
import { Catalogue } from './catalogue.types';
import { slotByKey } from './periods';

let catalogue: Catalogue | undefined;

addEventListener(
  'message',
  ({ data }: MessageEvent<ICatalogueResponse | AutoPlanRequest>) => {
    if ('units' in data) {
      catalogue = readCatalogue(data);
      return;
    }
    if (!catalogue) return;

    const reply = (message: AutoPlanReply) => postMessage(message);
    const goal: Goal = {
      ...data.goal,
      locked: data.goal.locked.map(({ code, slot }) => ({
        code,
        slot: slotByKey(slot)!,
      })),
    };
    const result = autoPlan(goal, catalogue);
    if (result.status === 'found')
      reply({
        ...result,
        placements: result.placements.map(({ code, slot }) => ({
          code,
          slot: slot.key,
        })),
      });
    else reply(result);
    if (result.status === 'impossible')
      reply({
        status: 'fixes',
        fixes: findFixes(goal, catalogue, result.conflict),
      });
  }
);
