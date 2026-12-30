import type {Context, Disaster} from '../../core/types'
import {pulse as shatter} from './shatter/pulse'
import {pulse as ignite} from './ignite/pulse'
import {pulse as geyser} from './geyser/pulse'
import {pulse as wrecking} from './wrecking/pulse'
import {pulse as boulder} from './boulder/pulse'
import {pulse as sinkhole} from './sinkhole/pulse'
import {pulse as laser} from './laser/pulse'
import {pulse as hail} from './hail/pulse'
import {pulse as volcano} from './volcano/pulse'
import {pulse as atomic} from './atomic/pulse'

export const expansion = {
  shatter, ignite, geyser, wrecking, boulder, sinkhole, laser, hail, volcano, atomic,
} satisfies Record<string,(ctx:Context,d:Disaster,tick:number)=>void>
export type ExpansionPower=keyof typeof expansion
