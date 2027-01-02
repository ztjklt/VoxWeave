"""Text-only recognizer doubles. No model, microphone or audio file is used."""
import unittest
from types import SimpleNamespace
from server.local_asr import recheck, recover_gap, recover_prefix


class LocalRecoveryAgreementTest(unittest.TestCase):
    # A length/slice witness for the real recovery logic. No PCM is allocated.
    span = range(9 * 16000)
    simplify = SimpleNamespace(convert=lambda s: s)
    prefix = '继续。'
    intro = '请大家依照说明核对展台上的设备。'
    tail = '工作人员会按顺序处理随后收到的所有申请。'

    def engine(self, line):
        def transcribe(*args, **kwargs):
            self.calls += 1
            return iter([SimpleNamespace(text=line, avg_logprob=-.24, no_speech_prob=.03)]), None
        self.calls = 0
        return SimpleNamespace(transcribe=transcribe)

    def check_dispute(self, left, right):
        first = self.prefix + self.intro + left + '。' + self.tail
        second = self.prefix + self.intro + right + '。' + self.tail
        with self.subTest(route='retry'):
            self.assertEqual(recheck(self.engine(second), self.span, self.simplify, first, retry=True),
                             ('', first + '\n' + second, None))
            self.assertEqual(self.calls, 1)
        with self.subTest(route='empty'):
            self.assertEqual(recover_gap(self.engine(second), self.span, self.simplify, '', first, True),
                             ('', second))
            self.assertEqual(self.calls, 1)
        with self.subTest(route='prefix'):
            self.assertEqual(recover_prefix(self.engine(second), self.span, self.simplify, self.prefix, first),
                             self.prefix)
            self.assertEqual(self.calls, 1)

    def test_short_final_preserves_its_own_sign_or_decimal_even_if_later_reads_match(self):
        for left, right in [('示值-5。', '示值5。'), ('示值+5。', '示值5。'),
                            ('读数3.6。', '读数36。'), ('波动-7%。', '波动7%。'),
                            ('编号A-17。', '编号A17。'), ('图3-2。', '图32。')]:
            with self.subTest(source=left):
                candidate = right + self.intro + self.tail
                self.assertEqual(recover_prefix(self.engine(candidate), self.span, self.simplify, left, candidate),
                                 left)
                self.assertEqual(self.calls, 1)

    def test_numbers_units_and_polarity(self):
        for a, b in [('净重5kg', '净重5mg'), ('投放5毫升', '投放5升'),
                     ('存储4GB', '存储4MB'), ('温度3℃', '温度3℉'),
                     ('增幅3.5%', '增幅35%'), ('变动-9%', '变动9%'),
                     ('回复为five件', '回复为nine件'), ('do not share', 'do share'),
                     ('off the record', 'on the record'), ('暂缓发放', '同意发放'),
                     ('不支持这项申请', '支持这项申请')]:
            with self.subTest(case=a):
                self.check_dispute(a, b)

    def test_explicit_names_and_roles(self):
        for a, b in [('这个系统的名称叫雾桥微光', '这个系统的名称叫雾桥微广'),
                     ('软件叫做Blue Lake', '软件叫做Blue Lane'),
                     ('项目名为简页', '项目名为浅叶'),
                     ('the package is called Winter Sky', 'the package is called Winter Sea'),
                     ('甲组发出，乙组接收', '乙组发出，甲组接收'),
                     ('东门收12套，西门收7套', '西门收12套，东门收7套'),
                     ('A组赞成，B组反对', 'A组反对，B组赞成'),
                     ('B-42组件', 'D-42组件'), ('附图3-2', '附图3-8')]:
            with self.subTest(case=a):
                self.check_dispute(a, b)

    def test_safe_recoveries_still_work(self):
        for a,b in [('模形','模型'), ('编号A-17','编号A-17'), ('附图3-2','附图3-2'),
                    ('附图3‐2','附图3-2'), ('A‑17组件','A-17组件'),
                    ('产品名为晚风，', '产品名为晚风。'), ('规格5 kg', '规格5kg'),
                    ('需要five boxes', '需要five boxes'),('甲组按时接收', '甲组按时接收'),
                    ('今天略早抵达', '今天稍早抵达')]:
            with self.subTest(case=a):
                first = self.prefix + self.intro + a + '。' + self.tail
                second = self.prefix + self.intro + b + '。' + self.tail
                self.assertEqual(recheck(self.engine(second), self.span, self.simplify, first, retry=True),
                                 (second, None, first if first != second else None))
                self.assertEqual(recover_gap(self.engine(second), self.span, self.simplify, '', first, True),
                                 (second, None))
                self.assertEqual(recover_prefix(self.engine(second), self.span, self.simplify, self.prefix, first),
                                 second)

    def test_ordinary_and_existing_guards(self):
        for a,b in [('字幕志愿者','正在核对'), ('请订阅订阅明镜与点点栏目','已经开始')]:
            self.assertEqual(recheck(self.engine(b),self.span,self.simplify,a),('', b, None))
        full = self.intro + self.tail
        self.assertEqual(recover_gap(self.engine(full),self.span,self.simplify,'',full,True,True),('',full))
        self.assertEqual(recover_gap(self.engine(full),self.span,self.simplify,self.tail,full,True),(full,None))
        self.assertEqual(recover_gap(self.engine(full),range(32000),self.simplify,'',full,False),('',None))
        self.assertEqual(self.calls,0)
        self.assertEqual(recheck(self.engine('替代内容'),self.span,self.simplify,'已确认'),('已确认',None,None))
        self.assertEqual(self.calls,0)

    def test_identifier_never_erases_a_real_unit_and_subject_binding(self):
        for a, b in [('图3-2米', '图3-2厘米'), ('X-5kg', 'X-5mg'),
                     ('净重5 kg each shipment', '净重5 mg each shipment'),
                     ('甲组3人支持，乙组反对', '甲组支持，乙组3人反对'),
                     ('小林交给小周', '小周交给小林'), ('甲支持乙', '乙支持甲'),
                     ('温度-5°C', '温度+5°C'), ('图3-2', '图3+2'),
                     ('这个项目叫日光港','这个项目叫日光湾')]:
            with self.subTest(case=a):
                self.check_dispute(a, b)

    def test_positive_context_and_formatting(self):
        for a, b in [('图3-2。', '图3‐2。'), ('编号A‑17。','编号A-17。'),
                     ('波动-5%。','波动-5%。'), ('读数3.6。','读数3.6。')]:
            with self.subTest(case=a):
                second = b + self.intro + self.tail
                self.assertEqual(recover_prefix(self.engine(second), self.span, self.simplify, a, second), second)
        for a, b in [('软件叫做Blue Lake.', '软件叫做Blue Lake'),
                     ('产品名为“秋云”', '产品名为秋云'),
                     ('请先将表格交给小周', '请把表格交给小周'),
                     ('今天登记了3.5米', '今天登记了3.5 米'),
                     ('温度为5℃', '温度为5°C')]:
            with self.subTest(case=a):
                self.assertEqual(recheck(self.engine(b), self.span, self.simplify, a, retry=True), (b, None, a))

    def test_approved_subject_can_reorder_an_unaffected_list(self):
        a, b = '我们支持蓝色和绿色两种方案。', '我们支持绿色和蓝色两种方案。'
        self.assertEqual(recheck(self.engine(b), self.span, self.simplify, a, retry=True), (b,None,a))

    def test_extended_signs_names_and_units(self):
        for a,b in [('利润五成','利润五折'), ('用量10μg','用量10mg'), ('测量值±5','测量值5'),
                    ('温度‐5℃','温度5℃'), ('不低于3升','不高于3升'),
                    ('产品名为流沙Jet', '产品名为流沙Net'),
                    ('小周向小叶汇报','小叶向小周汇报')]:
            with self.subTest(case=a):
                self.check_dispute(a, b)

    def test_benign_hyphens_and_reported_filler(self):
        a,b='工具名为Q‑16。', '工具名为Q-16。'
        self.assertEqual(recheck(self.engine(b), self.span, self.simplify, a, retry=True), (b,None,a))
        start='开场。'
        body='这项设计的细节实际参观人员不会全部看到，只有两位同事会参加演示'
        witness=start+'有人说'+body
        retry='有人说就是'+body
        self.assertEqual(recover_prefix(self.engine(retry),self.span,self.simplify,start,witness),start+retry)

    def test_saved_suffix_protects_its_own_sign(self):
        first='温度-5℃，请值班人员检查门窗装置。'
        other=self.intro+first.replace('-5','5')
        self.assertEqual(recover_gap(self.engine(other),self.span,self.simplify,first,other,True),
                         ('',first+'\n'+other))
