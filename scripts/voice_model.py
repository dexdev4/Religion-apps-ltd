"""Prepares the app's voice model: Kitten TTS nano 0.8 (Apache License 2.0, by KittenML).

Source: the float32 model, as packaged by sherpa-onnx:
  https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_8-fp32.tar.bz2
(the same weights as https://huggingface.co/KittenML/kitten-tts-nano-0.8-fp32).

    python3 -I scripts/voice_model.py path/to/kitten-nano-en-v0_8-fp32 public/voice

Writes:
  kitten-nano.onnx  the model with its large weights stored as int8, one scale per output channel, expanded
                    back to float32 inside the graph (the app asks ONNX Runtime to do that once, at load).
                    The arithmetic stays float32: about 15 MB instead of 57 MB, and closer to the original
                    than the published int8 model, which also quantizes the activations.
  voices.bin        the eight voices' style tables, float16, [8 voices][400 rows][256].

Needs: pip install onnx numpy
"""
import collections
import os
import sys

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

src, out = sys.argv[1], sys.argv[2]
MIN_SIZE = 4096

m = onnx.load(os.path.join(src, 'model.fp32.onnx'))
g = m.graph
users = collections.defaultdict(list)


def walk(graph):
    for n in graph.node:
        for i, name in enumerate(n.input):
            users[name].append((n.op_type, i))
        for a in n.attribute:
            if a.type == onnx.AttributeProto.GRAPH:
                walk(a.g)
            for sg in a.graphs:
                walk(sg)


walk(g)
keep, dq_nodes = [], []
for t in g.initializer:
    w = numpy_helper.to_array(t)
    if t.data_type != TensorProto.FLOAT or w.size < MIN_SIZE or w.ndim < 2:
        keep.append(t)
        continue
    ops = users[t.name]
    # One scale per output channel: the last axis of MatMul's B, axis 1 of ConvTranspose and LSTM weights, else 0.
    axis = 0
    if all(op == 'MatMul' and i == 1 for op, i in ops):
        axis = w.ndim - 1
    elif all(op in ('ConvTranspose', 'LSTM', 'GRU') for op, _ in ops):
        axis = 1
    channels = np.moveaxis(w, axis, 0).reshape(w.shape[axis], -1)
    scale = np.abs(channels).max(1) / 127.0
    scale[scale == 0] = 1e-8
    shape = [1] * w.ndim
    shape[axis] = -1
    q = np.clip(np.round(w / scale.reshape(shape)), -127, 127).astype(np.int8)
    keep += [
        numpy_helper.from_array(q, t.name + '__q'),
        numpy_helper.from_array(scale.astype(np.float32), t.name + '__s'),
        numpy_helper.from_array(np.zeros(w.shape[axis], np.int8), t.name + '__z'),
    ]
    dq_nodes.append(helper.make_node('DequantizeLinear', [t.name + '__q', t.name + '__s', t.name + '__z'], [t.name],
                                     axis=axis, name=t.name + '__dq'))
del g.initializer[:]
g.initializer.extend(keep)
nodes = list(g.node)
del g.node[:]
g.node.extend(dq_nodes + nodes)
m.producer_name = 'scripture-year voice_model.py'
onnx.checker.check_model(m)
os.makedirs(out, exist_ok=True)
onnx.save(m, os.path.join(out, 'kitten-nano.onnx'))

voices = np.fromfile(os.path.join(src, 'voices.bin'), dtype=np.float32).reshape(8, 400, 256)
voices.astype('<f2').tofile(os.path.join(out, 'voices.bin'))
print(f'{len(dq_nodes)} weights stored as int8;',
      f"model {os.path.getsize(os.path.join(out, 'kitten-nano.onnx')) / 1e6:.1f} MB,",
      f"voices {os.path.getsize(os.path.join(out, 'voices.bin')) / 1e6:.1f} MB")
