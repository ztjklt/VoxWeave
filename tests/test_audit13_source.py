"""Exercise the real JSON loop and filters with a deterministic segment iterator only."""
import ast
import base64
import copy
import json
from difflib import SequenceMatcher
from pathlib import Path
import re
from types import SimpleNamespace
import unicodedata
import unittest

tree = ast.parse((Path(__file__).resolve().parents[1]/'server/local_asr.py').read_text())
# Retain production decisions and thresholds, excluding imports, data conversion,
# speaker models and startup. No PCM, weights, subprocesses or third-party code.
defs = [node for node in tree.body if
        isinstance(node, ast.FunctionDef) and node.name not in {'send', 'convert'} or
        isinstance(node, ast.ClassDef) and node.name == 'SessionWhisper' or
        isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)
        and node.targets[0].id not in {'taps', 'filt'}]
loop = next(node for node in tree.body[-1].body if isinstance(node, ast.For)
            and isinstance(node.target, ast.Name) and node.target.id == 'line')
code = compile(ast.Module(defs, []), 'filters', 'exec')
work = compile(ast.Module([loop], []), 'request', 'exec')


def exercise(enabled, samples, mode='final', n=48000, evidence=None):
    env = dict(WhisperModel=object, copy=copy, re=re, unicodedata=unicodedata,
               json=json, base64=base64, SequenceMatcher=SequenceMatcher)
    exec(code, env)
    worker = env['SessionWhisper']()
    output, calls = [], []
    def transcribe(audio, **kwargs):
        calls.append(kwargs)
        response = samples[len(calls) - 1]
        return iter(SimpleNamespace(text=s, avg_logprob=score, no_speech_prob=.03) for s, score in response), None
    worker.transcribe = transcribe
    req = {'audio':'', 'mode':mode}
    if evidence is not None:
        req['gapEvidence'] = evidence
    if enabled:
        req['audit13'] = True
    env.update(engine=worker, sys=SimpleNamespace(stdin=[json.dumps(req)]),
               convert=lambda _:range(n), pool=None, speakers=None, is_mps=False,
               simplify=SimpleNamespace(convert=lambda s:s), send=output.append)
    exec(work, env)
    return output[0], calls


class AuditTest(unittest.TestCase):
    def paired(self, expected, *args, **kwargs):
        baseline, calls = exercise(False, *args, **kwargs)
        result, observed = exercise(True, *args, **kwargs)
        self.assertNotIn('audit13', baseline)
        self.assertEqual(result.pop('audit13', None), expected)
        self.assertEqual(result, baseline)
        self.assertEqual(calls, observed)
        return result, calls

    def test_floor_and_empty(self):
        for segments in ([], [('周六开放', -1.25)], [('！', -.2)]):
            result, calls = self.paired(['empty',False], [segments])
            self.assertEqual(result['text'], '')
            self.assertEqual(len(calls), 1)
        self.paired(['too-short',False], [], n=6399)

    def test_low_and_kept(self):
        line='周六'
        self.paired(['kept',False], [[(line,-.85)]])
        output, calls = self.paired(['low',True], [[(line,-.86)],[(line,-.2)]])
        self.assertEqual(output['text'],line)
        self.assertEqual([c['beam_size'] for c in calls], [3,5])

    def test_disagreement_is_never_promoted(self):
        for left,right in [('本次安排4辆车','本次安排9辆车'),('先不要送出','先送出'),
                           ('由甲给乙','由乙给甲'),('请勿记录','请记录')]:
            result, _ = self.paired(['low',True], [[(left,-.9)],[(right,-.2)]])
            self.assertEqual(result['text'],'')
            self.assertIn('gapReview',result)

    def gap(self, first, witness, other, *, held=None, review=False, score=-.3):
        expected = ['kept' if first else 'empty', False]
        if held is not None:
            expected.append(held)
        value, calls = self.paired(expected, [[(first, -.24)], [(other, score)]], n=160000,
                                   evidence={'text': witness, 'reviewOnly': review})
        if held:
            self.assertEqual(value['text'], '')
            self.assertEqual(value['gapReview'], (first + '\n' if first else '') + other)
        self.assertEqual(len(calls), 2)
        self.assertFalse(calls[1]['without_timestamps'])
        self.assertFalse(calls[1].get('initial_prompt'))
        return value

    def test_two_disjoint_anchors_do_not_give_publish_authority(self):
        head = '黄昏前庭院里的石桌上已经整齐摆放好茶杯'
        tail = '晚饭之后欢迎大家沿着步道去海边散步。'
        self.gap(tail, head, head + '。' + tail, review=True, held='tail-match')
        self.gap(tail, head, '刚才的事情请勿记录。', review=True, held='tail-veto')
        weak = self.gap(tail, head, head + '。' + tail, review=True, score=-1)
        self.assertEqual(weak['text'], tail)

    def test_earlier_evidence_cannot_become_a_publish_grant(self):
        suffix = '开场的演讲结束之后我们再去看展览。'
        full = '请大家进门之后把雨具放在架子上，' + suffix
        self.gap(suffix, full, '这句别投。', held='scope-veto')
        self.gap(suffix, full, full, review=True, held='review-only')
        recovered = self.gap(suffix, full, full)
        self.assertEqual(recovered['text'], full)
        self.assertEqual(recovered['gapRestored'], True)

    def test_alignment_and_safety_veto_are_distinct(self):
        prior = '采摘季节果园里到处可见前来采摘的游客。'
        other = '工坊开放之前请先在工作人员那里登记名字。'
        self.gap('', prior, other, held='alignment')
        for before, after in [('收了三张票', '收了四张票'), ('正在办理', '没有办理'),
                              ('收费是3.6元', '收费是36元')]:
            self.gap('', prior + before, prior + after, held='guarded')

    def test_no_flag_on_nonfinal_paths(self):
        for mode in ('draft','review'):
            self.paired(None, [[('进门后靠右走',-.9)]], mode=mode)


if __name__ == '__main__':
    unittest.main()
