"""An old partial is a reason to listen once, never a source of words."""
import io
import json
from pathlib import Path
import runpy
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from server.local_asr import recheck, recover_gap, recover_prefix


class CollapsedTailTest(unittest.TestCase):
    audio = range(9 * 16000)
    convert = SimpleNamespace(convert=lambda s: s)
    preview = '展馆本周重新布置入口导览和寄存处的标识'
    first = '展馆这周重新布置入口导览和寄存处的标识。'
    rest = '维修期间请各位从北面的通道离开。'

    def attempt(self, candidate, *, source=None, witness=None, review_only=True,
                audio=None, score=-.27, silence=.02, mps=True):
        calls = []
        self.calls = calls

        def transcribe(samples, **opts):
            calls.append((samples, opts))
            if isinstance(candidate, Exception):
                raise candidate
            return iter([SimpleNamespace(text=s, avg_logprob=p, no_speech_prob=q)
                         for s,p,q in (candidate if isinstance(candidate,list)
                                       else [(candidate,score,silence)])]), None

        worker = SimpleNamespace(transcribe=transcribe)
        return recover_gap(worker, self.audio if audio is None else audio, self.convert,
                           self.rest if source is None else source,
                           self.preview if witness is None else witness, mps, review_only)

    def test_earlier_partial_ended_before_the_real_tail(self):
        candidate = self.first + '出口旁的楼梯暂时封闭。' + self.rest
        for fast in [True, False]:
            text, held = self.attempt(candidate, mps=fast)
            self.assertEqual(text, '')
            self.assertEqual(held, self.rest + '\n' + candidate)
            self.assertNotIn('本周', held)
            self.assertEqual(len(self.calls), 1)
            samples, opts = self.calls[0]
            self.assertIs(samples, self.audio)
            self.assertFalse(opts.get('initial_prompt'))
            self.assertFalse(opts['condition_on_previous_text'])
            self.assertFalse(opts['without_timestamps'])
            self.assertEqual(opts['beam_size'], 2 if fast else 3)

    def test_longer_tail_and_different_punctuation_are_still_only_review(self):
        lead = '颁奖前大家依次把奖牌送到等候区'
        tail = '参赛队伍先在门厅集合，接着沿走廊进入大厅。'
        retry = '我们打算' + lead + '。' + tail.replace('门厅集合，', '门厅汇合。')
        self.assertEqual(self.attempt(retry,source=tail,witness=lead),
                         ('',tail+'\n'+retry))

    def test_conflicting_meaning_cannot_be_selected_automatically(self):
        for a, b in [('3.4米', '34米'), ('-5%', '5%'), ('七栋', '九栋'),
                     ('准时', '没有准时'), ('已经', '尚未'), ('照常', '取消'),
                     ('现场公开', '不要记录'), ('只是改动', '请撤回')]:
            with self.subTest(original=a, second=b):
                tail = '负责人准备' + a + '向所有参会人员说明变化。'
                retry = self.first + tail.replace(a,b)
                text, review = self.attempt(retry,source=tail)
                self.assertEqual((text,review), ('',tail+'\n'+retry))

    def test_do_not_trigger_for_normal_turns_or_missing_or_truncated_evidence(self):
        candidate = self.first + self.rest
        for override in [{'review_only': False}, {'review_only': 'yes'}, {'witness': ''},
                         {'witness': '入口改造期间'}, {'witness': self.rest},
                         {'witness': self.rest[:13]+'请当心脚下的台阶'},
                         {'witness': self.preview.ljust(192, ' ')},
                         {'audio': range(6*16000-1)}, {'source': '好。'},
                         {'source': '现在可以。'}, {'source': '7%'},
                         {'witness': '天气' * 90}, {'witness': '中文字幕志愿者'}]:
            self.assertEqual(self.attempt(candidate, **override), (override.get('source',self.rest),None))
            self.assertFalse(self.calls)

    def test_explicit_control_in_original_must_reach_the_existing_handler(self):
        for command in ['请撤回我刚才说过的这件事情。', '刚才我说的那个数字请收回。',
                        '请删掉刚才我说的那一段发言。', '上面这一段话请暂时不要记录。',
                        '上一句话请别在投影屏幕上展示。', '现在请取消展示我刚才的这句话。',
                        '以下的访谈资料只限内部保密。', 'Please keep this off the record.']:
            with self.subTest(command=command):
                self.assertEqual(self.attempt(self.first+command, source=command), (command,None))
                self.assertFalse(self.calls)

    def test_a_disputed_privacy_instruction_must_reach_the_nonretention_filter(self):
        for cue in ['不要记录。', '这段请别记下来。', '这件事请勿投到屏幕上。',
                    '刚才我说的话不要在白板上展示。', '提示，务必保密。', 'Off the record.']:
            with self.subTest(cue=cue):
                self.assertEqual(self.attempt(cue), ('', self.rest+'\n'+cue))

    def test_utf16_evidence_limit_matches_the_requesting_client(self):
        for suffix in ['🚲'*4,'🍶⚓']:
            sample = self.preview+suffix
            sample = sample.ljust(192-len(sample.encode('utf-16-le'))//2 + len(sample))
            self.assertEqual(self.attempt(self.first+self.rest,witness=sample), (self.rest,None))
            self.assertFalse(self.calls)

    def test_bare_projection_request_cannot_disappear_from_an_independent_reading(self):
        for cue in ['下一句别投。', '这句别投', '上句别投！', '这段先别\u200b 投，地址另发。',
                    '上 一 句 ，请 不 要 再 投 了。', '下段请勿投。', '别投这句。',
                    '刚才那段请暂停投。', '不要把这句话投上去。']:
            with self.subTest(cue=cue):
                self.assertEqual(self.attempt(cue), ('', self.rest+'\n'+cue))
                self.assertEqual(len(self.calls),1)
                # The original command must reach the existing service as-is.
                self.assertEqual(self.attempt(self.first+cue,source=cue),(cue,None))
                self.assertFalse(self.calls)

    def test_a_long_confirmed_instruction_goes_through_unchanged(self):
        line = '我刚才发言时说的上一句话先别投。'
        self.assertEqual(self.attempt(self.first+line,source=line), (line,None))
        self.assertFalse(self.calls)

    def test_a_veto_is_not_a_prefix_of_ordinary_verbs(self):
        for retry in ['现在先别投票。', '接球以后不要投篮。', '请勿投喂。', '先别投 资。',
                      '邮递员暂时不要投递包裹。', '别投诉同事。', '这次不许投标。',
                      '目前不需要投保。', '这些文件按部门分别投。', '请勿提及球员的远投。']:
            with self.subTest(retry=retry):
                self.assertEqual(self.attempt(retry), (self.rest,None))

    def test_weak_rereading_cannot_change_the_scope_of_a_projection_order(self):
        for a,b in [('上句别投。','这句别投。'), ('这句别投。','下句别投。'),
                    ('上句别投。','下句别投。'), ('这句别投。','这句别投？'),
                    ('上句别投。','上句别投资。'), ('别投上句。','别投下句。'),
                    ('下一句别投。','下一句别投票。'), ('上句别投。','有人说上句别投。')]:
            for original, other in [(a,b),(b,a)]:
                with self.subTest(original=original,other=other):
                    worker=Mock()
                    worker.transcribe.return_value=([SimpleNamespace(text=other,avg_logprob=-.2)],None)
                    self.assertEqual(recheck(worker,self.audio,self.convert,original,retry=True),
                                     ('',original+'\n'+other,None))

    def test_same_scope_and_ordinary_verbs_keep_the_normal_path(self):
        for a,b in [('上句别投。','上句别投。'), ('这句别投。','这 句 别 投！'),
                    ('别投资这个公司。','别投资这家公司。'), ('先别投票。','先别投票！')]:
            worker=Mock()
            worker.transcribe.return_value=([SimpleNamespace(text=b,avg_logprob=-.2)],None)
            self.assertEqual(recheck(worker,self.audio,self.convert,a,retry=True),
                             (b,None,a if a!=b else None))

    def test_ordinary_gap_must_not_lose_a_short_or_expanded_projection_request(self):
        line = self.first+self.rest
        for retry in ['上句别投。', '这句别投。', '下一句别投。', '上句别投。'+self.rest]:
            self.assertEqual(self.attempt(retry,witness=line,review_only=False),
                             ('',self.rest+'\n'+retry))
        self.assertEqual(self.attempt('上句别投。',source='',witness=line,review_only=False),
                         ('','上句别投。'))
        first='上句别投。'+self.rest
        second='这句别投。'+self.rest
        self.assertEqual(self.attempt(second,source='',witness=first,review_only=False),('',second))

    def test_a_short_prefix_cannot_be_expanded_into_a_different_order(self):
        for first,later in [('上句别投。', '上句别投票。'+self.rest),
                            ('刚才。', '刚才。上句别投。'+self.rest)]:
            worker=Mock()
            worker.transcribe.return_value=([SimpleNamespace(text=later,avg_logprob=-.25)],None)
            self.assertEqual(recover_prefix(worker,self.audio,self.convert,first,later),first)

    def test_apparent_order_prefix_needs_the_entire_turn_not_the_shifted_audio(self):
        first = '上句别投。'
        preview = '上句别投票，请先阅读通知里列出的注意事项。'
        full = '上句别投票，请先阅读通知上的注意事项。'
        # The normal prefix retry starts after the potential instruction.
        worker=Mock()
        worker.transcribe.return_value=([SimpleNamespace(text=full,avg_logprob=-.2)],None)
        self.assertEqual(recover_prefix(worker,self.audio,self.convert,first,preview),first)
        worker.transcribe.assert_not_called()
        self.assertEqual(self.attempt(full,source=first,witness=preview,review_only=False),
                         ('',first+'\n'+full))
        self.assertEqual(len(self.calls),1)
        self.assertIs(self.calls[0][0],self.audio)
        self.assertFalse(self.calls[0][1]['without_timestamps'])
        self.assertFalse(self.calls[0][1].get('initial_prompt'))
        self.assertEqual(self.attempt(first,source=first,witness=preview), (first,None))
        self.assertEqual(self.attempt('',source=first,witness=preview), (first,None))
        self.assertEqual(self.attempt(first,source=first,witness=''), (first,None))
        self.assertFalse(self.calls)

    def test_disputed_order_leaves_no_final_or_actionable_original_in_the_worker(self):
        a,b='上句别投。','这句别投。'
        class Reader:
            def __init__(self,*args,**kwargs):
                pass

            def transcribe(self,audio,**opts):
                line,score=(a,-.91) if opts['without_timestamps'] else (b,-.27)
                return iter([SimpleNamespace(text=line,avg_logprob=score,no_speech_prob=.04)]), None

        path=Path(__file__).parents[1]/'server'/'local_asr.py'
        data=io.StringIO(json.dumps(dict(mode='final',audio=''))+'\n')
        out=io.StringIO()
        with patch('faster_whisper.WhisperModel', Reader), patch('opencc.OpenCC',return_value=self.convert), \
                patch('sys.argv',[str(path),'unused']), patch('sys.stdin',data), patch('sys.stdout',out), \
                patch.dict('os.environ',{'FORMA_ASR_DEVICE':'cpu'}), \
                patch('base64.b64decode',return_value=bytes(2*48000)):
            runpy.run_path(str(path),run_name='__main__')
        self.assertEqual([json.loads(x) for x in out.getvalue().splitlines()],
                         [{'ready':True},{'text':'','speaker':None,'gapReview':a+'\n'+b}])

    def test_a_legitimate_short_answer_survives_draft_noise(self):
        for retry in [self.rest, self.first, '木工师傅讲解不同锯条的选择。'+self.rest,
                      self.first+'请在工作人员带领下从另一边参观。',
                      self.rest+self.first, self.preview[-4:]+self.rest,
                      self.first+self.rest+'随后领取证书。']:
            self.assertEqual(self.attempt(retry), (self.rest,None))

    def test_unrelated_ordinary_words_are_not_a_privacy_instruction(self):
        for retry in ['列车临时停靠，下一班发往西站。', '如果明晚不下雨可以看到星星。',
                      '个别展品计划在月底送回原收藏馆。', '今天的音乐会因故取消。',
                      '我们公司开创了全新的销售纪录。', 'The train set a speed record.']:
            with self.subTest(retry=retry):
                self.assertEqual(self.attempt(retry), (self.rest,None))

    def test_uncertain_alternatives_do_not_erase_any_words(self):
        candidate = self.first+self.rest
        for score,quiet in [(-1,.1),(-.3,.55), (float('nan'),.1),(-.1,float('nan'))]:
            self.assertEqual(self.attempt(candidate,score=score,silence=quiet), (self.rest,None))
        for retry in [RuntimeError('offline'), ValueError('offline'), '', '!!',
                      self.first+'暂停'*45+self.rest, '中文剧场',
                      self.first+self.rest+'中文字幕志愿者：小夏',
                      [(self.first,-.4,.01),(self.rest,-1.1,.1)]]:
            self.assertEqual(self.attempt(retry), (self.rest,None))
            self.assertEqual(len(self.calls),1)

    def test_an_existing_exact_gap_keeps_its_distinct_authority(self):
        entire = self.first+self.rest
        self.assertEqual(self.attempt(entire,witness=entire,review_only=False),(entire,None))
        self.assertEqual(self.attempt(entire,witness=entire),('',self.rest+'\n'+entire))
        self.assertEqual(self.attempt(entire,source='',witness=entire),('',entire))
        self.assertEqual(self.attempt(entire,witness=self.preview,review_only=False),(self.rest,None))
        self.assertFalse(self.calls)

    def test_worker_protocol_neither_publishes_nor_enrols_a_disputed_result(self):
        # Exercise both requests through the Python entry point. No actual
        # Whisper model, speaker model, microphone or clip is loaded.
        first, other = self.rest, self.first+self.rest
        calls = []

        class Reader:
            def __init__(self, *args, **kwargs):
                pass

            def transcribe(self, audio, **opts):
                calls.append(opts['without_timestamps'])
                line = first if opts['without_timestamps'] else other
                return iter([SimpleNamespace(text=line,avg_logprob=-.25,no_speech_prob=.03)]), None

        req = dict(mode='final', audio='', gapEvidence=dict(text=self.preview, reviewOnly=True))
        data = io.StringIO(json.dumps(req)+'\n'+json.dumps(dict(mode='final',audio=''))+'\n')
        out = io.StringIO()
        path = Path(__file__).parents[1]/'server'/'local_asr.py'
        speaker = Mock()
        fake = speaker.SpeakerEmbeddingExtractor.return_value
        fake.is_ready.return_value = True
        fake.compute.return_value = [1.,0.]
        with patch('faster_whisper.WhisperModel', Reader), patch('opencc.OpenCC',return_value=self.convert), \
                patch('sys.argv',[str(path),'unused','no-real-voices']), patch('sys.stdin',data), \
                patch('sys.stdout',out), patch.dict('os.environ',{'FORMA_ASR_DEVICE':'cpu'}), \
                patch.dict('sys.modules',{'sherpa_onnx':speaker}), \
                patch('base64.b64decode',return_value=b'\x00\x40'*(9*24000)):
            runpy.run_path(str(path),run_name='__main__')
        lines = [json.loads(x) for x in out.getvalue().splitlines()]
        self.assertEqual(lines,[{'ready':True}, {'text':'','speaker':None,'gapReview':first+'\n'+other},
                                {'text':first,'speaker':1}])
        self.assertEqual(calls,[True,False,True])
        # Only the accepted second request gets a whole-turn and two end embeddings.
        self.assertEqual(fake.compute.call_count, 3)
