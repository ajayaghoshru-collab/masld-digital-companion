import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:intl/intl.dart';

const apiBaseUrl = 'http://10.0.2.2:3000'; // Android emulator; change for a physical device.
void main() => runApp(const MasldApp());

class MasldApp extends StatelessWidget {
  const MasldApp({super.key});
  @override Widget build(BuildContext context) => MaterialApp(
    title: 'SMART LIVER', debugShowCheckedModeBanner: false,
    theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff17665f)),
      useMaterial3: true, scaffoldBackgroundColor: const Color(0xfff4f8f7)),
    home: const HomePage());
}

class Api {
  static Future<List<dynamic>> patients() async {
    final r=await http.get(Uri.parse('$apiBaseUrl/api/patients'));
    if(r.statusCode!=200) throw Exception('Unable to load participant profile');
    return jsonDecode(r.body) as List<dynamic>;
  }
  static Future<void> log(String id,String type,String status) async {
    await http.post(Uri.parse('$apiBaseUrl/api/patients/$id/logs'),
      headers:{'Content-Type':'application/json'},
      body:jsonEncode({'type':type,'status':status}));
  }
  static Future<void> weight(String id,double value) async {
    final r=await http.post(Uri.parse('$apiBaseUrl/api/patients/$id/weights'),
      headers:{'Content-Type':'application/json'},body:jsonEncode({'weight':value}));
    if(r.statusCode>=400) throw Exception('Weight could not be saved');
  }
  static Future<void> query(String id,String message) async {
    await http.post(Uri.parse('$apiBaseUrl/api/patients/$id/queries'),
      headers:{'Content-Type':'application/json'},body:jsonEncode({'message':message}));
  }
}

class HomePage extends StatefulWidget { const HomePage({super.key}); @override State<HomePage> createState()=>_HomePageState(); }
class _HomePageState extends State<HomePage> {
  int tab=0; List<dynamic> patients=[]; String? patientId; bool loading=true; String? error;
  Map<String,dynamic>? get patient {
    for(final p in patients){if(p['id']==patientId)return Map<String,dynamic>.from(p);}
    return patients.isNotEmpty?Map<String,dynamic>.from(patients.first):null;
  }
  @override void initState(){super.initState();load();}
  Future<void> load() async {try{final p=await Api.patients();if(!mounted)return;setState(()=>{patients=p,patientId??=(p.isNotEmpty?p.first['id']:null),loading=false,error=null});}catch(e){if(mounted)setState(()=>{loading=false,error=e.toString()});}}
  Future<void> record(String type,String status) async {if(patientId==null)return;try{await Api.log(patientId!,type,status);if(mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Entry recorded')));}catch(_){if(mounted)ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Could not connect to clinic server')));}}
  @override Widget build(BuildContext context){
    final titles=['Today','My plan','Medicines','My progress','Learn','Clinic'];
    return Scaffold(appBar:AppBar(title:const Text('SMART LIVER'),actions:[IconButton(onPressed:load,icon:const Icon(Icons.refresh))]),
      body:loading?const Center(child:CircularProgressIndicator()):error!=null?Center(child:Padding(padding:const EdgeInsets.all(24),child:Text('$error\n\nPlease check the clinic connection.'))):patient==null?const Center(child:Text('No participant profile found.')):RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
        Text('Hello, ${patient!['name']??'Participant'}',style:Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight:FontWeight.bold)),
        const Text('Small, consistent steps support long-term liver health.'),
        const SizedBox(height:14),
        if(patientId==null)const SizedBox.shrink(),
        if(patients.length>1)DropdownButton<String>(value:patientId,items:patients.map((p)=>DropdownMenuItem(value:p['id'] as String,child:Text(p['id'] as String))).toList(),onChanged:(v)=>setState(()=>patientId=v)),
        _buildTab(titles[tab]),
      ])),
      bottomNavigationBar:NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:const[
        NavigationDestination(icon:Icon(Icons.today_outlined),label:'Today'),
        NavigationDestination(icon:Icon(Icons.directions_walk),label:'Plan'),
        NavigationDestination(icon:Icon(Icons.medication_outlined),label:'Medicines'),
        NavigationDestination(icon:Icon(Icons.monitor_weight_outlined),label:'Progress'),
        NavigationDestination(icon:Icon(Icons.menu_book_outlined),label:'Learn'),
        NavigationDestination(icon:Icon(Icons.support_agent),label:'Clinic'),
      ]));
  }
  Widget _buildTab(String title){
    switch(tab){
      case 0:return Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        _card('Today’s check-in','Record your daily self-management activities.',Icons.check_circle_outline,[
          _action('Exercise completed',()=>record('exercise','completed')),
          _action('Healthy eating goal completed',()=>record('diet','completed')),
          _action('Medication taken as prescribed',()=>record('medication','taken')),
        ]),
        _card('Your agreed goal','Follow the plan discussed with your nurse. Change targets only after clinic review.',Icons.flag_outlined,[
          Text('Target weight: ${patient!['goalWeight']??'Not entered'} kg'),
          Text('Latest recorded weight: ${patient!['currentWeight']??'Not entered'} kg'),
        ]),
        _info('Emergency advice','This app is not an emergency service. For severe or urgent symptoms, seek immediate medical care.')
      ]);
      case 1:return Column(children:[
        _card('Daily activity plan','Example only — follow your individualized, nurse-approved activity plan.',Icons.directions_walk,[
          const Text('• Walking at a comfortable, agreed pace\n• Suitable resistance or flexibility activity\n• Gradual progression as advised by your clinical team'),
          _action('Mark today’s activity complete',()=>record('exercise','completed')),
          _action('Activity not completed',()=>record('exercise','not completed')),
        ]),
        _card('Daily food plan','Use the portion sizes and calorie targets agreed with your dietitian/nurse.',Icons.restaurant,[
          const Text('Breakfast: whole-grain option + protein-rich food\nLunch: vegetables + pulses + whole grain + suitable protein\nSnack: fruit or another planned healthy snack\nDinner: balanced meal with vegetables and suitable protein'),
          const Text('Prefer affordable local foods. Limit sugary drinks, refined carbohydrates, deep-fried and ultra-processed foods.'),
          _action('Mark diet goal complete',()=>record('diet','completed')),
        ]),
        _card('Reminders','Set reminders on your phone for exercise, meals, medicines and appointments.',Icons.alarm,[
          const Text('This starter version records check-ins. Device notifications and quiet hours require a notification-service integration.')
        ])
      ]);
      case 2:return Column(children:[
        _card('Medication schedule','Your medicine list should be entered and verified by the clinic team.',Icons.medication,[
          if((patient!['medicines'] as List? ?? []).isEmpty)const Text('No medicines have been added to this demo profile.') else ...((patient!['medicines'] as List).map((m)=>Text('• $m'))),
          _action('Taken as prescribed',()=>record('medication','taken')),
          _action('Missed — record for nurse review',()=>record('medication','missed')),
          const Text('Never double a dose or stop/change a medicine based on this app. Contact your prescriber for advice.')
        ])
      ]);
      case 3:return Column(children:[
        _card('Fortnightly weight check','Measure under similar conditions and enter your weight every 14 days, as advised.',Icons.monitor_weight,[
          Text('Latest: ${patient!['currentWeight']??'—'} kg'),
          _action('Enter weight',_enterWeight),
          ...((patient!['weights'] as List? ?? []).map((w)=>ListTile(dense:true,title:Text('${w['weight']} kg'),subtitle:Text(w['date'])))),
        ]),
        _info('Progress view','Your entries are self-reported. The clinic team may verify them during follow-up.')
      ]);
      case 4:return Column(children:[
        _card('Learn about MASLD','Short educational topics for discussion with your care team.',Icons.school_outlined,[
          const Text('• What is MASLD?\n• Sustainable weight reduction\n• Healthy eating and portion sizes\n• Physical activity and sedentary time\n• Alcohol avoidance\n• Sleep and comorbidity control\n• Medication adherence'),
          const Text('Educational content must be reviewed and approved by the institution before deployment.')
        ]),
        _card('Daily encouragement','“Progress is built through small, repeatable steps. One day at a time.”',Icons.favorite_outline,[])
      ]);
      default:return Column(children:[
        _card('Contact your clinic','Use this feature for non-urgent questions. Response hours and expected response times must be configured by the institution.',Icons.support_agent,[
          const Text('Gastroenterology / MASLD Nurse-Led Clinic'),
          _action('Send a non-urgent query',_sendQuery),
          const Text('Do not use app messaging for emergencies. Seek urgent medical care when needed.')
        ]),
        _info('Clinic hours','Add verified clinic phone number, operating hours and appointment details before pilot deployment.')
      ]);
    }
  }
  Widget _card(String title,String subtitle,IconData icon,List<Widget> children)=>Card(margin:const EdgeInsets.only(top:14),child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    Row(children:[Icon(icon,color:const Color(0xff17665f)),const SizedBox(width:10),Expanded(child:Text(title,style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)))]),
    const SizedBox(height:5),Text(subtitle,style:TextStyle(color:Colors.grey.shade700)),const SizedBox(height:10),...children
  ])));
  Widget _action(String text,VoidCallback onTap)=>Padding(padding:const EdgeInsets.only(top:7),child:OutlinedButton.icon(onPressed:onTap,icon:const Icon(Icons.check,size:18),label:Text(text),style:OutlinedButton.styleFrom(minimumSize:const Size(double.infinity,42),alignment:Alignment.centerLeft)));
  Widget _info(String title,String body)=>Container(margin:const EdgeInsets.only(top:14),padding:const EdgeInsets.all(15),decoration:BoxDecoration(color:const Color(0xfffff4e6),borderRadius:BorderRadius.circular(12)),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(title,style:const TextStyle(fontWeight:FontWeight.bold)),const SizedBox(height:5),Text(body)]));
  Future<void> _enterWeight() async {
    final c=TextEditingController();
    final value=await showDialog<String>(context:context,builder:(ctx)=>AlertDialog(title:const Text('Enter weight (kg)'),content:TextField(controller:c,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:const InputDecoration(hintText:'e.g. 75.5')),actions:[TextButton(onPressed:()=>Navigator.pop(ctx),child:const Text('Cancel')),FilledButton(onPressed:()=>Navigator.pop(ctx,c.text),child:const Text('Save'))]));
    final w=double.tryParse(value??'');if(w==null||patientId==null)return;
    try{await Api.weight(patientId!,w);await load();if(mounted)ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Weight saved')));}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Future<void> _sendQuery() async {
    final c=TextEditingController();
    final msg=await showDialog<String>(context:context,builder:(ctx)=>AlertDialog(title:const Text('Non-urgent clinic query'),content:TextField(controller:c,maxLines:4,decoration:const InputDecoration(hintText:'Type your question')),actions:[TextButton(onPressed:()=>Navigator.pop(ctx),child:const Text('Cancel')),FilledButton(onPressed:()=>Navigator.pop(ctx,c.text),child:const Text('Send'))]));
    if((msg??'').trim().isEmpty||patientId==null)return;
    try{await Api.query(patientId!,msg!.trim());if(mounted)ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Query sent to clinic queue')));}catch(_){if(mounted)ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Could not send query')));}
  }
}
