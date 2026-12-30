import type { Factory } from '../../core/types'
import type { ExpansionPower } from './pulses'
import shatter from './shatter'
import ignite from './ignite'
import geyser from './geyser'
import wrecking from './wrecking'
import boulder from './boulder'
import sinkhole from './sinkhole'
import laser from './laser'
import hail from './hail'
import volcano from './volcano'
import atomic from './atomic'

export const visuals={
  shatter, ignite, geyser, wrecking, boulder, sinkhole, laser, hail, volcano, atomic,
} satisfies Record<ExpansionPower,Factory>
