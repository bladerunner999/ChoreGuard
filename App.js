import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { View, Text, TouchableOpacity, TextInput, ScrollView, Image, Modal as RNModal, Dimensions, Platform, StatusBar, Keyboard, TouchableWithoutFeedback, Alert, KeyboardAvoidingView, ActivityIndicator, Animated, NativeModules, AppState, Linking } from "react-native";
import { useFonts, Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from "@expo-google-fonts/nunito";
import { LilitaOne_400Regular } from "@expo-google-fonts/lilita-one";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { auth, db, storage } from "./firebase";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, sendPasswordResetEmail } from "firebase/auth";
import { doc, setDoc, getDoc, collection, onSnapshot, updateDoc, deleteDoc, addDoc, query, where, getDocs } from "firebase/firestore";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";

// ── Screen Lock Native Module (only works in standalone iOS build, gracefully fails in Expo Go) ──
const ScreenLock=NativeModules.ScreenLockModule||null;
const SL={
  available:!!ScreenLock,
  requestAuth:async()=>{if(!ScreenLock)return"unavailable";try{return await ScreenLock.requestAuthorization();}catch(e){console.log("SL auth error:",e);return"error";}},
  checkAuth:async()=>{if(!ScreenLock)return"unavailable";try{return await ScreenLock.checkAuthStatus();}catch(e){return"error";}},
  showPicker:async()=>{if(!ScreenLock)return{count:-1};try{return await ScreenLock.showAppPicker();}catch(e){console.log("SL picker error:",e);return{count:-1};}},
  shield:async(name)=>{if(!ScreenLock)return;try{await ScreenLock.shieldApps(name);}catch(e){console.log("SL shield error:",e);}},
  unshield:async()=>{if(!ScreenLock)return;try{await ScreenLock.unshieldApps();}catch(e){console.log("SL unshield error:",e);}},
  setBedtime:async(h,m)=>{if(!ScreenLock)return;try{await ScreenLock.scheduleBedtime(h,m);}catch(e){console.log("SL bedtime error:",e);}},
  cancelBedtime:async()=>{if(!ScreenLock)return;try{await ScreenLock.cancelBedtime();}catch(e){}},
  getCount:async()=>{if(!ScreenLock)return 0;try{return await ScreenLock.getSelectedCount();}catch(e){return 0;}},
};
// Shield lock flag - prevents re-shielding right after unshield
let _shieldLocked=false;let _newDayRunning=false;
let _childDeviceIdRef=null;
let _mismatchShown=false;
let _celebSeen=false;

const{width:W}=Dimensions.get("window");let _storedPin="1234";const uid=()=>"id_"+Math.random().toString(36).substring(2,10)+"_"+Date.now().toString(36);const NOW=new Date();
const MO=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MOFULL=["January","February","March","April","May","June","July","August","September","October","November","December"];
const DOW=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const pL=(s)=>{if(!s)return null;const p=s.split("-").map(Number);if(p.length!==3||isNaN(p[0]))return null;return new Date(p[0],p[1]-1,p[2]);};
const fD=(s)=>{if(!s)return"";const d=pL(s);if(!d)return"";return`${MO[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;};
const tDS=(y,m,d)=>`${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
const sortK=(k)=>[...k].sort((a,b)=>{if(!a.birthday&&!b.birthday)return 0;if(!a.birthday)return 1;if(!b.birthday)return-1;return pL(a.birthday)-pL(b.birthday);});

const C={bg:"#111111",pb:"#0a0a0a",cd:"rgba(255,255,255,0.05)",cb:"rgba(255,255,255,0.1)",p:"#3b82f6",pk:"#f472b6",g:"#4ade80",bl:"#60a5fa",r:"#f87171",y:"#facc15",t:"#f5f5f5",ts:"#a3a3a3",tm:"#737373",td:"#525252",dp:"#3b82f6",dg:"#16a34a"};
const CL=["Clean your room","Take out the trash","Unload dishwasher","Load dishwasher","Vacuum living room","Sweep kitchen floor","Wipe down counters","Make your bed","Fold laundry","Put away laundry","Feed the pet(s)","Walk the dog","Water the plants","Take out recycling","Clean bathroom sink","Organize bookshelf","Dust furniture","Set the table","Clear the table","Mop the floor"];
const HL=["Math worksheet","Read for 20 minutes","Read for 30 minutes","Spelling practice","Science project","Write in journal","Study for test","Practice instrument (30 min)","Book report","Flashcard review","Finish essay draft","History reading","Vocabulary words","Online lesson","Art project","Foreign language practice"];
const AE={People:["👦","👧","🧒","👶","👦🏻","👦🏼","👦🏽","👦🏾","👦🏿","👧🏻","👧🏼","👧🏽","👧🏾","👧🏿","🧒🏻","🧒🏼","🧒🏽","🧒🏾","🧒🏿","👨","👩","🧑","👨🏻","👨🏼","👨🏽","👩🏻","👩🏼","👩🏽","🧙","🧚","🦸","🦸‍♂️","🦸‍♀️","🤴","👸","👨‍👩‍👧","👨‍👩‍👧‍👦"],Animals:["🐱","🐶","🐭","🐹","🐰","🦊","🐻","🐼","🐨","🐯","🦁","🐮","🐷","🐸","🐵","🐧","🦉","🐴","🦄","🦋","🐢","🐙","🦈","🐬","🐳","🦔","🐺","🦒","🐘"],Objects:["🧹","🧽","🧺","✨","💪","🏠","🗑️","♻️","📚","📖","📝","✏️","🎒","🎨","🎵","💻","🧠","🔒","🛡️","👑","🌟","🚀","⭐","🎯","🏆","📷","🎁"],Celebration:["🎉","🥳","🎊","🎈","🌈","💥","🔥","💯","🏅","🎆","🙌","👏","🥇","🏆","🎂","🧁"],Nature:["🌸","🌺","🌻","🌹","🌷","🌿","🍀","🌴","☀️","🌙","⭐","🌊","❄️","🌈","💧","⚡"],Activities:["⚽","🏀","🏈","⚾","🎾","🎮","🕹️","🎲","🧩","🎤","🎧","🎸","🎹","🎬","🎨","🚴"],Symbols:["❤️","🧡","💛","💚","💙","💜","🖤","💖","✅","❌","💬","🤝","✌️","👍","💤"]};
const APP_CATALOG=[
  // Social
  {id:"youtube",n:"YouTube",i:"▶️",c:"#FF0000",cat:"Social"},
  {id:"tiktok",n:"TikTok",i:"🎵",c:"#69C9D0",cat:"Social"},
  {id:"instagram",n:"Instagram",i:"📸",c:"#E1306C",cat:"Social"},
  {id:"snapchat",n:"Snapchat",i:"👻",c:"#FFFC00",cat:"Social"},
  {id:"facebook",n:"Facebook",i:"👤",c:"#1877F2",cat:"Social"},
  {id:"twitter",n:"X / Twitter",i:"🐦",c:"#1DA1F2",cat:"Social"},
  {id:"reddit",n:"Reddit",i:"🤖",c:"#FF4500",cat:"Social"},
  {id:"discord",n:"Discord",i:"💬",c:"#5865F2",cat:"Social"},
  {id:"pinterest",n:"Pinterest",i:"📌",c:"#E60023",cat:"Social"},
  {id:"whatsapp",n:"WhatsApp",i:"💚",c:"#25D366",cat:"Social"},
  // Gaming
  {id:"roblox",n:"Roblox",i:"🎮",c:"#00A2FF",cat:"Gaming"},
  {id:"minecraft",n:"Minecraft",i:"⛏️",c:"#62B847",cat:"Gaming"},
  {id:"fortnite",n:"Fortnite",i:"🔫",c:"#9D4DBB",cat:"Gaming"},
  {id:"amongus",n:"Among Us",i:"🚀",c:"#C51111",cat:"Gaming"},
  {id:"brawlstars",n:"Brawl Stars",i:"⭐",c:"#F7931E",cat:"Gaming"},
  {id:"clashofclans",n:"Clash of Clans",i:"⚔️",c:"#508D2E",cat:"Gaming"},
  {id:"applearcade",n:"Apple Arcade",i:"🕹️",c:"#0066CC",cat:"Gaming"},
  {id:"steam",n:"Steam",i:"🎮",c:"#1B2838",cat:"Gaming"},
  // Streaming
  {id:"netflix",n:"Netflix",i:"🎬",c:"#E50914",cat:"Streaming"},
  {id:"disneyplus",n:"Disney+",i:"🏰",c:"#113CCF",cat:"Streaming"},
  {id:"hulu",n:"Hulu",i:"📺",c:"#1CE783",cat:"Streaming"},
  {id:"twitch",n:"Twitch",i:"🟣",c:"#9146FF",cat:"Streaming"},
  {id:"spotify",n:"Spotify",i:"🎧",c:"#1DB954",cat:"Streaming"},
  {id:"applemusic",n:"Apple Music",i:"🎶",c:"#FA243C",cat:"Streaming"},
  {id:"appletv",n:"Apple TV",i:"📺",c:"#555555",cat:"Streaming"},
  // Essentials (commonly always-allowed)
  {id:"messages",n:"Messages",i:"💬",c:"#34C759",cat:"Essential"},
  {id:"phone",n:"Phone",i:"📞",c:"#34C759",cat:"Essential"},
  {id:"facetime",n:"FaceTime",i:"📹",c:"#34C759",cat:"Essential"},
  {id:"maps",n:"Maps",i:"🗺️",c:"#5AC8FA",cat:"Essential"},
  {id:"camera",n:"Camera",i:"📷",c:"#555555",cat:"Essential"},
  {id:"safari",n:"Safari",i:"🧭",c:"#006CFF",cat:"Essential"},
  {id:"chrome",n:"Chrome",i:"🌐",c:"#4285F4",cat:"Essential"},
  // Education
  {id:"khanacademy",n:"Khan Academy",i:"🎓",c:"#14BF96",cat:"Education"},
  {id:"duolingo",n:"Duolingo",i:"🦉",c:"#58CC02",cat:"Education"},
  {id:"googleclass",n:"Google Classroom",i:"📚",c:"#0F9D58",cat:"Education"},
  {id:"photomath",n:"Photomath",i:"📐",c:"#FF3B30",cat:"Education"},
  {id:"calculator",n:"Calculator",i:"🔢",c:"#FF9500",cat:"Education"},
];
const APP_CATS=["Social","Gaming","Streaming","Essential","Education"];
const ROLES=[
  {id:"parent",name:"Parent",emoji:"👨‍👩‍👧",desc:"Full control",perms:{addKids:true,editKids:true,removeKids:true,manageApps:true,setBedtime:true,setRecurring:true,addTasks:true,reviewProof:true,approveReject:true,manageGoals:true,newDay:true,lockUnlock:true,customize:true}},
  {id:"guardian",name:"Guardian",emoji:"🤝",desc:"Manage tasks & approve",perms:{addKids:false,editKids:false,removeKids:false,manageApps:false,setBedtime:false,setRecurring:true,addTasks:true,reviewProof:true,approveReject:true,manageGoals:true,newDay:false,lockUnlock:true,customize:false}},
  {id:"grandma",name:"Grandma",emoji:"👵",desc:"Review & approve",perms:{addKids:false,editKids:false,removeKids:false,manageApps:false,setBedtime:false,setRecurring:false,addTasks:true,reviewProof:true,approveReject:true,manageGoals:false,newDay:false,lockUnlock:true,customize:false}},
  {id:"grandpa",name:"Grandpa",emoji:"👴",desc:"Review & approve",perms:{addKids:false,editKids:false,removeKids:false,manageApps:false,setBedtime:false,setRecurring:false,addTasks:true,reviewProof:true,approveReject:true,manageGoals:false,newDay:false,lockUnlock:true,customize:false}},
  {id:"babysitter",name:"Babysitter",emoji:"🧑‍🍼",desc:"Approve tasks only",perms:{addKids:false,editKids:false,removeKids:false,manageApps:false,setBedtime:false,setRecurring:false,addTasks:false,reviewProof:true,approveReject:true,manageGoals:false,newDay:false,lockUnlock:true,customize:false}},
];
const getRole=(id)=>ROLES.find(r=>r.id===id)||ROLES[0];
const getPerms=(id)=>getRole(id).perms;
// ── Firebase Helpers ──
const genFamilyCode=()=>{const w=["BEAR","STAR","WOLF","HAWK","LUNA","SAGE","PINE","RUBY","WAVE","BLAZE"];const r=w[Math.floor(Math.random()*w.length)];const n=Math.random().toString(36).substring(2,6).toUpperCase();return`${r}-${n}`;};
const fsWrite=async(path,data)=>{try{await setDoc(doc(db,...path.split("/")),data,{merge:true});}catch(e){console.log("fsWrite error:",e);}};
const fsAdd=async(collPath,data)=>{try{const ref=await addDoc(collection(db,...collPath.split("/")),data);return ref.id;}catch(e){console.log("fsAdd error:",e);return null;}};
const fsDelete=async(path)=>{try{await deleteDoc(doc(db,...path.split("/")));}catch(e){console.log("fsDelete error:",e);}};

// ── Notifications Setup ──
Notifications.setNotificationHandler({handleNotification:async()=>({shouldShowAlert:true,shouldPlaySound:true,shouldSetBadge:true})});
const requestNotifPermission=async()=>{
  if(!Device.isDevice)return;
  const{status:existing}=await Notifications.getPermissionsAsync();
  if(existing!=="granted"){await Notifications.requestPermissionsAsync();}
  if(Platform.OS==="android"){Notifications.setNotificationChannelAsync("default",{name:"default",importance:Notifications.AndroidImportance.MAX});}
};
// Get and store FCM-compatible device push token
const getPushToken=async(userId,familyId)=>{
  if(!Device.isDevice)return null;
  try{
    const{status}=await Notifications.getPermissionsAsync();
    if(status!=="granted"){return null;}
    const deviceToken=await Notifications.getDevicePushTokenAsync();
    let tokenStr=typeof deviceToken?.data==="string"?deviceToken.data:JSON.stringify(deviceToken?.data);
    // Clean the token - remove spaces, angle brackets, quotes
    if(tokenStr){
      tokenStr=tokenStr.replace(/[<>\s"]/g,"").trim();
    }
    if(tokenStr&&userId&&familyId){
      const tokenDoc={token:tokenStr,type:"apns",updatedAt:new Date().toISOString()};
      fsWrite(`families/${familyId}/pushTokens/${userId}`,tokenDoc);
      fsWrite(`users/${userId}`,{pushToken:tokenStr});
    }
    return tokenStr||null;
  }catch(e){return null;}
};
// System notification (local on-device)
const sendSystemNotif=async(title,body)=>{try{await Notifications.scheduleNotificationAsync({content:{title,body,sound:"default"},trigger:{seconds:1}});}catch(e){}};

// ── Global toast queue (local in-app banners) ──
let _toastQueue=[];let _toastListener=null;let _skipSave=false;
let _celebQueue=[];let _celebListener=null;
const addCelebGlobal=(c)=>{_celebQueue.push(c);if(_celebListener)_celebListener([..._celebQueue]);};
// sendLocalNotif: system notif + in-app toast (parent devices only show both, child devices only system notif)
const sendLocalNotif=(title,body)=>{sendSystemNotif(title,body);if(!_childDeviceIdRef){_toastQueue.push({id:Date.now()+Math.random(),title,body});if(_toastListener)_toastListener([..._toastQueue]);}};

// ── Cloud notifications (cross-device via Firestore + Push) ──
let _familyIdRef=null;
const sendCloudNotif=async(title,body,forRole,childId,action)=>{
  if(!_familyIdRef)return;
  try{await addDoc(collection(db,"families",_familyIdRef,"notifications"),{title,body,forRole,childId:childId||null,action:action||null,createdAt:new Date().toISOString()});}catch(e){console.log("Cloud notif error:",e);}
};
// ── Haptics Helpers ──
const hap={light:()=>Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),med:()=>Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),heavy:()=>Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),success:()=>Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),warning:()=>Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),error:()=>Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),tap:()=>Haptics.selectionAsync()};
const F={r:"Nunito_400Regular",s:"Nunito_600SemiBold",b:"Nunito_700Bold",xb:"Nunito_800ExtraBold",bl:"Nunito_900Black",d:"LilitaOne_400Regular"};

// ── Shared ──
const Btn=({onPress,children,style,ts,disabled})=><TouchableOpacity onPress={onPress} activeOpacity={0.7} disabled={disabled} style={[{borderRadius:12,alignItems:"center",justifyContent:"center"},style]}>{typeof children==="string"?<Text style={[{fontFamily:F.xb,fontSize:13,color:"#fff"},ts]}>{children}</Text>:children}</TouchableOpacity>;
const CalIcon=({size=16})=>{const d=new Date();const day=d.getDate();const mon=MO[d.getMonth()].toUpperCase();const s=size;return<View style={{width:s,height:s,borderRadius:s*0.2,backgroundColor:"#ef4444",overflow:"hidden",alignItems:"center"}}><View style={{width:"100%",height:s*0.32,backgroundColor:"#ef4444",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:s*0.18,fontFamily:F.xb,color:"#fff",lineHeight:s*0.22}}>{mon}</Text></View><View style={{flex:1,width:"100%",backgroundColor:"#fff",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:s*0.42,fontFamily:F.bl,color:"#111111",lineHeight:s*0.48}}>{day}</Text></View></View>;};
const SH=({children})=><Text style={{fontSize:12,textTransform:"uppercase",letterSpacing:2,color:C.tm,fontFamily:F.xb,marginBottom:12}}>{children}</Text>;
const Cd=({children,style})=><View style={[{backgroundColor:C.cd,borderWidth:1.5,borderColor:C.cb,borderRadius:14,padding:14},style]}>{children}</View>;
const DI=({value,onChangeText,placeholder,multiline,allowNewlines,style:s})=><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#555" multiline={multiline} returnKeyType={allowNewlines?"default":"done"} blurOnSubmit={!allowNewlines} onSubmitEditing={allowNewlines?undefined:Keyboard.dismiss} style={[{backgroundColor:"rgba(255,255,255,0.06)",borderWidth:1.5,borderColor:"rgba(255,255,255,0.08)",borderRadius:12,padding:10,color:C.t,fontFamily:F.r,fontSize:13},multiline&&{minHeight:50,textAlignVertical:"top"},s]}/>;

const BM=({visible,onClose,title,children})=><RNModal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
  <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1}}>
  <View style={{flex:1,backgroundColor:"rgba(0,0,0,0.7)",justifyContent:"flex-end"}}>
    <TouchableOpacity activeOpacity={1} onPress={onClose} style={{position:"absolute",top:0,left:0,right:0,bottom:0}}/>
    <View style={{backgroundColor:"#1a1a1a",borderTopLeftRadius:24,borderTopRightRadius:24,maxHeight:"90%"}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",padding:16,borderBottomWidth:1,borderBottomColor:"rgba(255,255,255,0.06)"}}>
        <Text style={{fontFamily:F.d,fontSize:18,color:C.t}}>{title}</Text>
        <TouchableOpacity onPress={onClose} style={{width:34,height:34,borderRadius:10,backgroundColor:"rgba(255,255,255,0.08)",alignItems:"center",justifyContent:"center"}}><Text style={{color:C.ts,fontSize:18}}>✕</Text></TouchableOpacity>
      </View>
      <ScrollView bounces={true} style={{padding:16}} contentContainerStyle={{paddingBottom:60}} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">{children}</ScrollView>
    </View>
  </View>
  </KeyboardAvoidingView>
</RNModal>;

// ── INLINE Date Picker (renders inside parent, NOT a modal) ──
function InlineDatePicker({value,onSelect}){
  const cur=value?pL(value):null;
  const[open,setOpen]=useState(false);
  const[step,setStep]=useState("year");
  const[sy,setSy]=useState(cur?cur.getFullYear():NOW.getFullYear());
  const[sm,setSm]=useState(cur?cur.getMonth():NOW.getMonth());

  const reset=()=>{setOpen(false);setStep("year");};
  const years=[];for(let y=NOW.getFullYear()+2;y>=NOW.getFullYear()-25;y--)years.push(y);
  const dim=new Date(sy,sm+1,0).getDate();const fd=new Date(sy,sm,1).getDay();const cw=(W-100)/7;

  if(!open)return<TouchableOpacity onPress={()=>{const c2=value?pL(value):null;setSy(c2?c2.getFullYear():NOW.getFullYear());setSm(c2?c2.getMonth():NOW.getMonth());setStep("year");setOpen(true);}} style={{backgroundColor:"rgba(255,255,255,0.06)",borderWidth:1.5,borderColor:"rgba(255,255,255,0.08)",borderRadius:12,padding:12}}>
    <Text style={{color:value?C.t:C.td,fontFamily:F.r,fontSize:14}}>{value?fD(value):"Tap to select date..."}</Text>
  </TouchableOpacity>;

  return<View style={{backgroundColor:"rgba(255,255,255,0.03)",borderWidth:1.5,borderColor:"rgba(59,130,246,0.2)",borderRadius:14,padding:12}}>
    <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:6}}><CalIcon size={16}/><Text style={{fontFamily:F.xb,fontSize:13,color:C.p}}>{step==="year"?"Pick Year":step==="month"?"Pick Month":"Pick Day"}</Text></View>
      <TouchableOpacity onPress={reset}><Text style={{color:C.ts,fontFamily:F.b,fontSize:12}}>Close</Text></TouchableOpacity>
    </View>
    {step!=="year"&&<TouchableOpacity onPress={()=>setStep(step==="day"?"month":"year")} style={{marginBottom:10}}><Text style={{color:C.p,fontFamily:F.b,fontSize:12}}>← Back</Text></TouchableOpacity>}

    {step==="year"&&<View style={{flexDirection:"row",flexWrap:"wrap",gap:6,justifyContent:"center"}}>
      {years.map(y=><TouchableOpacity key={y} onPress={()=>{setSy(y);setStep("month");}} style={{width:68,paddingVertical:10,borderRadius:10,alignItems:"center",backgroundColor:cur&&y===cur.getFullYear()?"rgba(59,130,246,0.2)":C.cd,borderWidth:1.5,borderColor:cur&&y===cur.getFullYear()?C.p:C.cb}}><Text style={{fontFamily:F.b,fontSize:14,color:C.t}}>{y}</Text></TouchableOpacity>)}
    </View>}

    {step==="month"&&<View>
      <Text style={{fontSize:13,color:C.ts,fontFamily:F.s,marginBottom:8,textAlign:"center"}}>{sy}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:6,justifyContent:"center"}}>
        {MOFULL.map((m,i)=><TouchableOpacity key={i} onPress={()=>{setSm(i);setStep("day");}} style={{width:(W-100)/3-6,paddingVertical:12,borderRadius:10,alignItems:"center",backgroundColor:cur&&i===cur.getMonth()&&sy===cur.getFullYear()?"rgba(59,130,246,0.2)":C.cd,borderWidth:1.5,borderColor:cur&&i===cur.getMonth()&&sy===cur.getFullYear()?C.p:C.cb}}><Text style={{fontFamily:F.b,fontSize:13,color:C.t}}>{m}</Text></TouchableOpacity>)}
      </View>
    </View>}

    {step==="day"&&<View>
      <Text style={{fontSize:14,color:C.t,fontFamily:F.xb,marginBottom:10,textAlign:"center"}}>{MOFULL[sm]} {sy}</Text>
      <View style={{flexDirection:"row",marginBottom:4}}>{DOW.map(d=><View key={d} style={{width:cw,alignItems:"center"}}><Text style={{fontSize:9,fontFamily:F.xb,color:C.td}}>{d}</Text></View>)}</View>
      <View style={{flexDirection:"row",flexWrap:"wrap"}}>
        {Array.from({length:fd}).map((_,i)=><View key={`e${i}`} style={{width:cw,height:cw}}/>)}
        {Array.from({length:dim},(_,i)=>i+1).map(day=>{
          const isT=day===NOW.getDate()&&sm===NOW.getMonth()&&sy===NOW.getFullYear();
          const isS=cur&&day===cur.getDate()&&sm===cur.getMonth()&&sy===cur.getFullYear();
          return<TouchableOpacity key={day} onPress={()=>{onSelect(tDS(sy,sm,day));reset();}} style={{width:cw,height:cw,borderRadius:8,alignItems:"center",justifyContent:"center",marginBottom:2,backgroundColor:isS?C.dp:isT?"rgba(96,165,250,0.15)":"transparent",borderWidth:isT&&!isS?1.5:0,borderColor:"rgba(96,165,250,0.4)"}}><Text style={{fontFamily:isS||isT?F.bl:F.b,fontSize:13,color:isS?"#fff":isT?C.bl:C.t}}>{day}</Text></TouchableOpacity>;
        })}
      </View>
    </View>}

    {value?<TouchableOpacity onPress={()=>{onSelect("");reset();}} style={{marginTop:8}}><Text style={{color:C.r,fontFamily:F.b,fontSize:12,textAlign:"center"}}>Clear Date</Text></TouchableOpacity>:null}
  </View>;
}

// ── INLINE Time Picker ──

// ── Inline Bedtime Picker ──
function InlineBedtime({value,onSelect}){
  const[open,setOpen]=useState(false);
  const parts=value?value.split(":").map(Number):[20,0];
  const[hr,setHr]=useState(parts[0]);const[mn,setMn]=useState(parts[1]);
  const fmt12=(h,m)=>h===0?"12:"+String(m).padStart(2,"0")+" AM":h<12?h+":"+String(m).padStart(2,"0")+" AM":h===12?"12:"+String(m).padStart(2,"0")+" PM":(h-12)+":"+String(m).padStart(2,"0")+" PM";
  const SB2=({onPress,label})=><TouchableOpacity onPress={onPress} style={{width:40,height:40,borderRadius:10,backgroundColor:"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center",borderWidth:1.5,borderColor:C.cb}}><Text style={{color:C.t,fontSize:16,fontFamily:F.b}}>{label}</Text></TouchableOpacity>;

  if(!open)return<TouchableOpacity onPress={()=>{const p=value?value.split(":").map(Number):[20,0];setHr(p[0]);setMn(p[1]);setOpen(true);}} style={{backgroundColor:"rgba(255,255,255,0.06)",borderWidth:1.5,borderColor:"rgba(255,255,255,0.08)",borderRadius:12,padding:12}}>
    <Text style={{color:value?C.t:C.td,fontFamily:F.r,fontSize:14}}>{value?`🌙 ${fmt12(...value.split(":").map(Number))}`:"Tap to set bedtime..."}</Text>
  </TouchableOpacity>;

  return<View style={{backgroundColor:"rgba(255,255,255,0.03)",borderWidth:1.5,borderColor:"rgba(59,130,246,0.2)",borderRadius:14,padding:12}}>
    <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
      <Text style={{fontFamily:F.xb,fontSize:13,color:"#60a5fa"}}>🌙 Bedtime</Text>
      <TouchableOpacity onPress={()=>setOpen(false)}><Text style={{color:C.ts,fontFamily:F.b,fontSize:12}}>Close</Text></TouchableOpacity>
    </View>
    <View style={{alignItems:"center"}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:12}}>
        <View style={{alignItems:"center",gap:5}}><SB2 onPress={()=>setHr(h=>(h+1)%24)} label="▲"/><View style={{width:56,height:46,borderRadius:12,backgroundColor:"rgba(59,130,246,0.15)",borderWidth:2,borderColor:"rgba(59,130,246,0.3)",alignItems:"center",justifyContent:"center"}}><Text style={{fontFamily:F.bl,fontSize:22,color:C.t}}>{String(hr).padStart(2,"0")}</Text></View><SB2 onPress={()=>setHr(h=>(h-1+24)%24)} label="▼"/></View>
        <Text style={{fontSize:24,fontFamily:F.bl,color:C.tm}}>:</Text>
        <View style={{alignItems:"center",gap:5}}><SB2 onPress={()=>setMn(m=>(m+15)%60)} label="▲"/><View style={{width:56,height:46,borderRadius:12,backgroundColor:"rgba(59,130,246,0.15)",borderWidth:2,borderColor:"rgba(59,130,246,0.3)",alignItems:"center",justifyContent:"center"}}><Text style={{fontFamily:F.bl,fontSize:22,color:C.t}}>{String(mn).padStart(2,"0")}</Text></View><SB2 onPress={()=>setMn(m=>(m-15+60)%60)} label="▼"/></View>
      </View>
      <Text style={{fontSize:13,color:C.ts,fontFamily:F.s,marginTop:8}}>{fmt12(hr,mn)}</Text>
      <View style={{flexDirection:"row",gap:8,marginTop:10}}>
        <Btn onPress={()=>{onSelect(`${String(hr).padStart(2,"0")}:${String(mn).padStart(2,"0")}`);setOpen(false);}} style={{paddingVertical:9,paddingHorizontal:24,backgroundColor:"#3b82f6"}}>Set Bedtime</Btn>
        {value?<Btn onPress={()=>{onSelect("");setOpen(false);}} style={{paddingVertical:9,paddingHorizontal:16,backgroundColor:"rgba(239,68,68,0.1)",borderWidth:1.5,borderColor:"rgba(239,68,68,0.2)"}} ts={{color:C.r}}>Clear</Btn>:null}
      </View>
    </View>
  </View>;
}

const RECUR_OPTS=[{v:"",l:"One-time"},{v:"daily",l:"Daily"},{v:"weekdays",l:"Weekdays"},{v:"weekends",l:"Weekends"},{v:"sun",l:"Sun"},{v:"mon",l:"Mon"},{v:"tue",l:"Tue"},{v:"wed",l:"Wed"},{v:"thu",l:"Thu"},{v:"fri",l:"Fri"},{v:"sat",l:"Sat"}];
const DOW_MAP={sun:0,mon:1,tue:2,wed:3,thu:4,fri:5,sat:6};
const fmtR=(r)=>{if(!r)return"";const days={sun:"Sun",mon:"Mon",tue:"Tue",wed:"Wed",thu:"Thu",fri:"Fri",sat:"Sat"};return days[r]?"Every "+days[r]:r.charAt(0).toUpperCase()+r.slice(1);};
const goalCountdown=(dl)=>{if(!dl)return null;const d=pL(dl);if(!d)return null;const diff=Math.ceil((d-NOW)/(864e5));if(diff<0)return{text:`${Math.abs(diff)}d overdue`,color:C.r};if(diff===0)return{text:"Due today!",color:C.y};if(diff===1)return{text:"Due tomorrow",color:C.y};if(diff<=7)return{text:`${diff} days left`,color:C.y};if(diff<=30)return{text:`${diff} days left`,color:C.p};return{text:`${diff} days left`,color:C.tm};};

// ── Celebration Overlay ──
const PARTY_EMOJIS=["🎉","🎊","⭐","🌟","💥","🔥","🏆","👏","🥳","✨","💪","🎯","🎁","💯","🙌","🤩"];
function Celebration({visible,message,subMessage,onDone}){
  const fullH=Dimensions.get("screen").height;
  const particles=useRef([...Array(32)].map(()=>({x:Math.random()*W,delay:Math.random()*600,emoji:PARTY_EMOJIS[Math.floor(Math.random()*PARTY_EMOJIS.length)],size:18+Math.random()*22,speed:1800+Math.random()*2000,wiggle:Math.random()*60-30}))).current;
  const anims=useRef(particles.map(()=>new Animated.Value(0))).current;
  const scaleAnim=useRef(new Animated.Value(0)).current;
  const fadeAnim=useRef(new Animated.Value(1)).current;
  const[done,setDone]=useState(false);
  const dismiss=useCallback(()=>{if(done)return;setDone(true);onDone&&onDone();},[done,onDone]);
  useEffect(()=>{if(!visible)return;setDone(false);
    fadeAnim.setValue(1);scaleAnim.setValue(0);
    Animated.spring(scaleAnim,{toValue:1,friction:4,tension:50,useNativeDriver:true}).start();
    anims.forEach((a,i)=>{a.setValue(0);Animated.timing(a,{toValue:1,duration:particles[i].speed,delay:particles[i].delay,useNativeDriver:true}).start();});
    const t=setTimeout(()=>{Animated.timing(fadeAnim,{toValue:0,duration:400,useNativeDriver:true}).start(()=>dismiss());},3000);
    return()=>clearTimeout(t);
  },[visible]);
  if(!visible||done)return null;
  return<TouchableOpacity activeOpacity={1} onPress={dismiss} style={{position:"absolute",top:0,left:0,right:0,height:fullH,zIndex:9999,elevation:9999}}>
    <Animated.View style={{position:"absolute",top:0,left:0,right:0,bottom:0,opacity:fadeAnim}}>
      <View style={{position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"rgba(0,0,0,0.5)"}}/>
      {particles.map((p,i)=><Animated.Text key={i} style={{position:"absolute",left:p.x,top:0,fontSize:p.size,opacity:anims[i].interpolate({inputRange:[0,0.15,0.8,1],outputRange:[0,1,1,0]}),transform:[{translateY:anims[i].interpolate({inputRange:[0,1],outputRange:[-80,fullH+60]})},{rotate:anims[i].interpolate({inputRange:[0,1],outputRange:["0deg",`${p.wiggle*6}deg`]})}]}}>{p.emoji}</Animated.Text>)}
      <View style={{position:"absolute",top:0,left:0,right:0,bottom:0,alignItems:"center",justifyContent:"center"}}>
        <Animated.View style={{alignItems:"center",transform:[{scale:scaleAnim}]}}>
          <Text style={{fontSize:64,marginBottom:12}}>🎉</Text>
          <Text style={{fontFamily:F.d,fontSize:28,color:"#fff",textAlign:"center",marginBottom:6}}>{message||"Awesome!"}</Text>
          {subMessage&&<Text style={{fontFamily:F.s,fontSize:15,color:"rgba(255,255,255,0.8)",textAlign:"center"}}>{subMessage}</Text>}
        </Animated.View>
      </View>
    </Animated.View>
  </TouchableOpacity>;}

function EmojiPicker({current,onSelect,onClose}){const[tab,setTab]=useState("People");const[search,setSearch]=useState("");const tabs=Object.keys(AE);const filtered=search?Object.values(AE).flat().filter(e=>e.includes(search)):AE[tab]||[];
  return<View><Text style={{fontSize:12,color:C.tm,fontFamily:F.s,marginBottom:8}}>Current: <Text style={{fontSize:28}}>{current}</Text></Text>
    <DI value={search} onChangeText={setSearch} placeholder="Search emojis..." style={{marginBottom:10}}/>
    {!search&&<ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:10}}>{tabs.map(t=><TouchableOpacity key={t} onPress={()=>setTab(t)} style={{paddingHorizontal:10,paddingVertical:5,borderRadius:8,marginRight:6,backgroundColor:tab===t?"rgba(59,130,246,0.2)":"rgba(255,255,255,0.04)",borderWidth:1.5,borderColor:tab===t?"rgba(59,130,246,0.3)":"transparent"}}><Text style={{color:C.t,fontFamily:F.b,fontSize:11}}>{t}</Text></TouchableOpacity>)}</ScrollView>}
    <ScrollView style={{maxHeight:220}} contentContainerStyle={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{filtered.map((e,i)=><TouchableOpacity key={i} onPress={()=>{onSelect(e);onClose();}} style={{width:42,height:42,borderRadius:10,alignItems:"center",justifyContent:"center",backgroundColor:e===current?"rgba(59,130,246,0.2)":"rgba(255,255,255,0.04)",borderWidth:2,borderColor:e===current?C.p:"transparent"}}><Text style={{fontSize:22}}>{e}</Text></TouchableOpacity>)}</ScrollView>
  </View>;}

function PhotoProof({photo,onChange}){
  const pick=async()=>{const{status}=await ImagePicker.requestMediaLibraryPermissionsAsync();if(status!=="granted")return;const r=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],quality:0.7,allowsEditing:true});if(!r.canceled&&r.assets?.[0])onChange(r.assets[0].uri);};
  const take=async()=>{const{status}=await ImagePicker.requestCameraPermissionsAsync();if(status!=="granted")return;const r=await ImagePicker.launchCameraAsync({quality:0.7,allowsEditing:true});if(!r.canceled&&r.assets?.[0])onChange(r.assets[0].uri);};
  return<View style={{marginBottom:10}}>{photo?<View><Image source={{uri:photo}} style={{width:"100%",height:140,borderRadius:14,borderWidth:2,borderColor:"rgba(59,130,246,0.2)"}}/><TouchableOpacity onPress={()=>onChange(null)} style={{position:"absolute",top:6,right:6,width:26,height:26,borderRadius:13,backgroundColor:"rgba(0,0,0,0.7)",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:13}}>✕</Text></TouchableOpacity></View>
    :<View style={{flexDirection:"row",gap:8}}><TouchableOpacity onPress={take} style={{flex:1,height:60,borderRadius:14,backgroundColor:"rgba(124,58,237,0.06)",borderWidth:2,borderColor:"rgba(59,130,246,0.2)",borderStyle:"dashed",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:18}}>📷</Text><Text style={{color:C.p,fontFamily:F.b,fontSize:11,marginTop:2}}>Camera</Text></TouchableOpacity><TouchableOpacity onPress={pick} style={{flex:1,height:60,borderRadius:14,backgroundColor:"rgba(124,58,237,0.06)",borderWidth:2,borderColor:"rgba(59,130,246,0.2)",borderStyle:"dashed",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:18}}>🖼️</Text><Text style={{color:C.p,fontFamily:F.b,fontSize:11,marginTop:2}}>Gallery</Text></TouchableOpacity></View>}</View>;}

// ── Calendar View ──
function CalView({tasks,goals,kids}){const[mo,setMo]=useState(NOW.getMonth());const[yr,setYr]=useState(NOW.getFullYear());const[sd,setSd]=useState(null);const dim=new Date(yr,mo+1,0).getDate();const fd2=new Date(yr,mo,1).getDay();const cw=(W-72)/7;
  const bdays=useMemo(()=>{const m={};kids.forEach(k=>{if(!k.birthday)return;const d=pL(k.birthday);if(!d)return;m[`${d.getMonth()}-${d.getDate()}`]=[...(m[`${d.getMonth()}-${d.getDate()}`]||[]),k];});return m;},[kids]);
  const gd=(day)=>{const ds=tDS(yr,mo,day);return{ts:tasks.filter(t=>t.dueDate===ds),gs:goals.filter(g=>g.deadline===ds),bs:bdays[`${mo}-${day}`]||[]};};const it=(d)=>d===NOW.getDate()&&mo===NOW.getMonth()&&yr===NOW.getFullYear();const sel=sd?gd(sd):null;
  return<View>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:16}}><TouchableOpacity onPress={()=>{if(mo===0){setMo(11);setYr(y=>y-1);}else setMo(m=>m-1);setSd(null);}} style={{width:36,height:36,borderRadius:10,backgroundColor:"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center"}}><Text style={{color:C.t,fontSize:16}}>‹</Text></TouchableOpacity><Text style={{fontFamily:F.d,fontSize:18,color:C.t}}>{MO[mo]} {yr}</Text><TouchableOpacity onPress={()=>{if(mo===11){setMo(0);setYr(y=>y+1);}else setMo(m=>m+1);setSd(null);}} style={{width:36,height:36,borderRadius:10,backgroundColor:"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center"}}><Text style={{color:C.t,fontSize:16}}>›</Text></TouchableOpacity></View>
    <View style={{flexDirection:"row",marginBottom:4}}>{DOW.map(d=><View key={d} style={{width:cw,alignItems:"center"}}><Text style={{fontSize:10,fontFamily:F.xb,color:C.td}}>{d}</Text></View>)}</View>
    <View style={{flexDirection:"row",flexWrap:"wrap"}}>{Array.from({length:fd2}).map((_,i)=><View key={`e${i}`} style={{width:cw,height:cw}}/>)}{Array.from({length:dim},(_,i)=>i+1).map(day=>{const{ts:dt,gs:dg,bs:db}=gd(day);const has=dt.length>0||dg.length>0||db.length>0;const s=sd===day;return<TouchableOpacity key={day} onPress={()=>setSd(s?null:day)} style={{width:cw,height:cw,borderRadius:10,alignItems:"center",justifyContent:"center",backgroundColor:s?"rgba(59,130,246,0.2)":it(day)?"rgba(96,165,250,0.15)":"rgba(255,255,255,0.03)",borderWidth:s?2:it(day)?2:1,borderColor:s?C.p:it(day)?"rgba(96,165,250,0.4)":"rgba(255,255,255,0.04)",marginBottom:3}}><Text style={{fontFamily:it(day)?F.bl:F.b,fontSize:13,color:it(day)?C.bl:C.t}}>{day}</Text>{has&&<View style={{flexDirection:"row",gap:2,position:"absolute",bottom:3}}>{dt.length>0&&<View style={{width:4,height:4,borderRadius:2,backgroundColor:C.p}}/>}{dg.length>0&&<View style={{width:4,height:4,borderRadius:2,backgroundColor:C.y}}/>}{db.length>0&&<View style={{width:4,height:4,borderRadius:2,backgroundColor:C.pk}}/>}</View>}</TouchableOpacity>;})}</View>
    <View style={{flexDirection:"row",justifyContent:"center",gap:14,marginTop:10}}>{[[C.p,"Tasks"],[C.y,"Goals"],[C.pk,"Birthdays"]].map(([c,l])=><View key={l} style={{flexDirection:"row",alignItems:"center",gap:4}}><View style={{width:8,height:8,borderRadius:4,backgroundColor:c}}/><Text style={{fontSize:10,color:C.tm,fontFamily:F.b}}>{l}</Text></View>)}</View>
    {sel&&sd&&<Cd style={{marginTop:14}}><Text style={{fontSize:14,fontFamily:F.xb,color:C.t,marginBottom:8}}>{MO[mo]} {sd}, {yr}</Text>{sel.bs.map(k=><View key={k.id} style={{padding:8,borderRadius:10,backgroundColor:"rgba(244,114,182,0.1)",marginBottom:4}}><Text style={{fontSize:13,color:"#f9a8d4",fontFamily:F.b}}>🎂 {k.name}'s Birthday!</Text></View>)}{sel.ts.map(t=><View key={t.id} style={{padding:8,borderRadius:10,backgroundColor:"rgba(59,130,246,0.08)",marginBottom:4}}><Text style={{fontSize:13,color:"#93c5fd",fontFamily:F.s}}>{t.type==="chore"?"🧹":"📚"} {t.label}</Text></View>)}{sel.gs.map(g=><View key={g.id} style={{padding:8,borderRadius:10,backgroundColor:"rgba(45,212,191,0.08)",marginBottom:4}}><Text style={{fontSize:13,color:"#2dd4bf",fontFamily:F.s}}>🎯 {g.title}</Text></View>)}{!sel.bs.length&&!sel.ts.length&&!sel.gs.length&&<Text style={{fontSize:12,color:C.td,fontFamily:F.s}}>Nothing scheduled.</Text>}</Cd>}
  </View>;}

// ── Setup ──
function SetupScreen({onComplete}){const[role,setRole]=useState(null);const[nm,setNm]=useState("");const[em,setEm]=useState("🧒");const[bd,setBd]=useState("");const[bt,setBt]=useState("");const[pe,setPe]=useState(false);const ins=useSafeAreaInsets();
  return<KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1,backgroundColor:C.bg}}><ScrollView contentContainerStyle={{flexGrow:1,alignItems:"center",justifyContent:"center",paddingTop:ins.top+20,paddingBottom:40,paddingHorizontal:24}} keyboardShouldPersistTaps="handled">
    <Text style={{fontSize:56,marginBottom:12}}>🛡️</Text><Text style={{fontFamily:F.d,fontSize:32,color:C.p,marginBottom:4}}>ChoreGuard</Text><Text style={{color:C.ts,fontFamily:F.s,fontSize:14,marginBottom:32}}>Let's set things up!</Text>
    <Text style={{fontSize:13,color:C.tm,fontFamily:F.xb,textTransform:"uppercase",letterSpacing:2,marginBottom:12}}>I am a...</Text>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:10,marginBottom:28,width:"100%"}}>{ROLES.map(r=><TouchableOpacity key={r.id} onPress={()=>setRole(r.id)} style={{width:(W-68)/2,paddingVertical:14,borderRadius:16,alignItems:"center",backgroundColor:role===r.id?"rgba(59,130,246,0.15)":C.cd,borderWidth:2,borderColor:role===r.id?"rgba(59,130,246,0.4)":C.cb}}><Text style={{fontSize:26,marginBottom:3}}>{r.emoji}</Text><Text style={{fontFamily:F.xb,fontSize:13,color:C.t}}>{r.name}</Text><Text style={{fontFamily:F.r,fontSize:10,color:C.tm,marginTop:2}}>{r.desc}</Text></TouchableOpacity>)}</View>
    <Text style={{fontSize:13,color:C.tm,fontFamily:F.xb,textTransform:"uppercase",letterSpacing:2,marginBottom:12}}>First child</Text>
    <View style={{width:"100%"}}>
      <TouchableOpacity onPress={()=>setPe(true)} style={{alignSelf:"center",width:72,height:72,borderRadius:18,borderWidth:3,borderColor:"rgba(59,130,246,0.3)",borderStyle:"dashed",alignItems:"center",justifyContent:"center",marginBottom:6}}><Text style={{fontSize:48}}>{em}</Text></TouchableOpacity>
      <Text style={{textAlign:"center",fontSize:10,color:C.tm,fontFamily:F.s,marginBottom:14}}>Tap to pick avatar</Text>
      <DI value={nm} onChangeText={setNm} placeholder="Child's name" style={{marginBottom:10}}/>
      <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>Birthday</Text>
      <InlineDatePicker value={bd} onSelect={setBd}/>
      <View style={{height:10}}/>
      <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>Bedtime</Text>
      <InlineBedtime value={bt} onSelect={setBt}/>
      <View style={{height:16}}/>
      <Btn onPress={()=>{if(!nm.trim()||!role)return;onComplete({role,child:{id:uid(),name:nm.trim(),emoji:em,birthday:bd||null,bedtime:bt||null,lockedApps:["youtube","tiktok","roblox","minecraft","instagram"],alwaysAllowed:["messages","phone","facetime"]}});}} disabled={!role||!nm.trim()} style={{paddingVertical:14,backgroundColor:role&&nm.trim()?C.dp:"rgba(255,255,255,0.06)"}}>Get Started →</Btn>
    </View>
  </ScrollView>
  <BM visible={pe} onClose={()=>setPe(false)} title="Pick Avatar"><EmojiPicker current={em} onSelect={e=>setEm(e)} onClose={()=>setPe(false)}/></BM>
  </KeyboardAvoidingView>;}

// ── Kid View ──
function KidView({child,tasks,setTasks,goals,iu,emojis,customApps,streaks,stars,setStars,rewards,setRewards,onCeleb,isChildDevice:icd,onParentAccess}){const[ot,setOt]=useState(null);const[pt2,setPt2]=useState("");const[pp,setPp]=useState(null);const ins=useSafeAreaInsets();
  const allApps2=[...APP_CATALOG,...(customApps||[])];
  const my=tasks.filter(t=>t.childId===child.id&&!t.removed);const pend=my.filter(t=>t.proofSubmitted&&!t.approved).length;const myFamG=goals.filter(g=>!g.childId);const myPersG=goals.filter(g=>g.childId===child.id);const prog=my.length?(my.filter(t=>t.approved).length/my.length):0;
  const[uploading,setUploading]=useState(false);
  const sub=async(tid)=>{if(!pt2.trim()&&!pp)return;
    let photoUrl=null;
    if(pp){
      try{setUploading(true);
        const resp=await fetch(pp);const blob=await resp.blob();
        const photoRef=storageRef(storage,`proof/${child.id}/${tid}_${Date.now()}.jpg`);
        await uploadBytes(photoRef,blob);
        photoUrl=await getDownloadURL(photoRef);
      }catch(e){console.log("Photo upload error:",e);Alert.alert("Upload Error","Couldn't upload photo. Try again.");setUploading(false);return;}
      setUploading(false);
    }
    setTasks(p=>p.map(t=>t.id===tid?{...t,done:true,proofSubmitted:true,proofText:pt2.trim(),proofPhoto:photoUrl,rejectionReason:null}:t));hap.success();sendCloudNotif("📤 Proof Submitted",`${child.name} submitted proof for a task!`,"handler",child.id);setPt2("");setPp(null);setOt(null);Keyboard.dismiss();};
  const lockedApps=allApps2.filter(a=>(child.lockedApps||[]).includes(a.id));
  const alwaysApps=allApps2.filter(a=>(child.alwaysAllowed||[]).includes(a.id));
  const st=streaks[child.id]||{current:0,best:0};const myStars=stars[child.id]||0;
  const myRewards=(rewards||[]).filter(r=>{if(r.claimed)return false;if((r.claimedByKids||[]).includes(child.id))return false;if(r.childId&&r.childId!==child.id)return false;return true;});
  return<View style={{flex:1}}><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1,backgroundColor:C.bg}}><ScrollView contentContainerStyle={{paddingTop:ins.top+12,paddingBottom:100,paddingHorizontal:20}} keyboardShouldPersistTaps="handled">
    <TouchableOpacity activeOpacity={1} onLongPress={()=>{if(icd){hap.heavy();onParentAccess&&onParentAccess();}}} delayLongPress={1500} style={{flexDirection:"row",alignItems:"center",gap:10,marginBottom:4}}><Text style={{fontSize:28}}>{emojis.shield}</Text><Text style={{fontFamily:F.d,fontSize:24,color:C.p}}>ChoreGuard</Text></TouchableOpacity>
    {iu?<View style={{marginLeft:38,marginBottom:12}}>
      <Text style={{fontSize:13,color:C.g,fontFamily:F.b,marginBottom:2}}>🎉 Congrats {child.name}! Your apps are unlocked{child.bedtime?` until your bedtime at ${(()=>{const[h,m]=child.bedtime.split(":").map(Number);return h===0?"12:"+String(m).padStart(2,"0")+" AM":h<12?h+":"+String(m).padStart(2,"0")+" AM":h===12?"12:"+String(m).padStart(2,"0")+" PM":(h-12)+":"+String(m).padStart(2,"0")+" PM";})()}`:""}!</Text>
    </View>
    :<View style={{marginLeft:38,marginBottom:12}}>
      <Text style={{fontSize:13,color:C.ts,fontFamily:F.s,marginBottom:2}}>Hi {child.name}! Complete tasks to unlock apps.</Text>
      {child.bedtime?<View style={{flexDirection:"row",alignItems:"center",gap:6}}><Text style={{fontSize:12}}>🌙</Text><Text style={{fontSize:11,color:"#60a5fa",fontFamily:F.s}}>Bedtime: {(()=>{const[h,m]=child.bedtime.split(":").map(Number);return h===0?"12:"+String(m).padStart(2,"0")+" AM":h<12?h+":"+String(m).padStart(2,"0")+" AM":h===12?"12:"+String(m).padStart(2,"0")+" PM":(h-12)+":"+String(m).padStart(2,"0")+" PM";})()}</Text></View>:null}
    </View>}
    {/* Streak + Stars banner */}
    <View style={{flexDirection:"row",gap:8,marginBottom:16}}>
      <View style={{flex:1,padding:12,borderRadius:14,backgroundColor:st.current>0?"rgba(251,146,60,0.1)":"rgba(255,255,255,0.03)",borderWidth:1.5,borderColor:st.current>0?"rgba(251,146,60,0.2)":"rgba(255,255,255,0.06)",alignItems:"center"}}>
        <Text style={{fontSize:24}}>{st.current>0?"🔥":"❄️"}</Text>
        <Text style={{fontSize:18,fontFamily:F.bl,color:st.current>0?"#fb923c":C.td}}>{st.current}</Text>
        <Text style={{fontSize:9,fontFamily:F.xb,color:C.tm}}>DAY STREAK</Text>
        {st.best>0&&<Text style={{fontSize:9,fontFamily:F.r,color:C.td,marginTop:2}}>Best: {st.best}</Text>}
      </View>
      <View style={{flex:1,padding:12,borderRadius:14,backgroundColor:myStars>0?"rgba(45,212,191,0.1)":"rgba(255,255,255,0.03)",borderWidth:1.5,borderColor:myStars>0?"rgba(45,212,191,0.2)":"rgba(255,255,255,0.06)",alignItems:"center"}}>
        <Text style={{fontSize:24}}>⭐</Text>
        <Text style={{fontSize:18,fontFamily:F.bl,color:myStars>0?C.y:C.td}}>{myStars}</Text>
        <Text style={{fontSize:9,fontFamily:F.xb,color:C.tm}}>STARS EARNED</Text>
      </View>
    </View>

    <View style={{padding:16,borderRadius:14,backgroundColor:iu?"rgba(52,211,153,0.08)":"rgba(124,58,237,0.06)",borderWidth:1.5,borderColor:iu?"rgba(52,211,153,0.2)":"rgba(59,130,246,0.15)",marginBottom:16,alignItems:"center"}}><Text style={{fontSize:24,marginBottom:6}}>{iu?"🟢":"🔐"}</Text><Text style={{fontSize:13,fontFamily:F.b,color:iu?C.g:C.p}}>{iu?"Apps Unlocked!":"Apps Locked"}</Text><Text style={{fontSize:11,fontFamily:F.r,color:C.tm,marginTop:4,textAlign:"center"}}>{iu?"Great job! Your apps are available until bedtime. 🎮":"Complete your tasks and get them approved to unlock your apps!"}</Text></View>
    <View style={{flexDirection:"row",justifyContent:"space-between",marginBottom:6}}><Text style={{fontSize:11,fontFamily:F.b,color:C.ts}}>Progress</Text><Text style={{fontSize:11,fontFamily:F.xb,color:C.p}}>{my.filter(t=>t.approved).length}/{my.length}</Text></View>
    <View style={{height:8,borderRadius:99,backgroundColor:"rgba(255,255,255,0.06)",marginBottom:pend>0?4:20,overflow:"hidden"}}><View style={{height:"100%",borderRadius:99,width:`${prog*100}%`,backgroundColor:C.p}}/></View>
    {pend>0&&<Text style={{fontSize:11,color:C.y,fontFamily:F.b,textAlign:"center",marginBottom:16}}>⏳ {pend} pending</Text>}
    <SH>Today's Tasks</SH>
    {my.length===0&&<View style={{alignItems:"center",padding:24}}><Text style={{fontSize:32}}>📭</Text><Text style={{fontSize:12,fontFamily:F.b,color:C.td,marginTop:6}}>No tasks yet!</Text></View>}
    {my.map(task=>{const cs=!task.proofSubmitted&&!task.approved;const sc=task.approved?C.g:task.proofSubmitted?C.y:task.rejectionReason?C.r:"#3b82f6";const sl=task.approved?"Approved ✓":task.proofSubmitted?"Pending":task.rejectionReason?"Sent Back":"To Do";const io=ot===task.id;
      return<Cd key={task.id} style={{marginBottom:8,backgroundColor:task.approved?"rgba(34,197,94,0.08)":io?"rgba(59,130,246,0.12)":C.cd,borderColor:task.approved?"rgba(34,197,94,0.2)":io?"rgba(59,130,246,0.3)":C.cb}}>
        <TouchableOpacity onPress={()=>{Keyboard.dismiss();cs&&setOt(io?null:task.id);}} activeOpacity={cs?0.7:1} style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
          <View style={{flexDirection:"row",alignItems:"center",gap:10,flex:1}}><View style={{width:32,height:32,borderRadius:8,backgroundColor:task.type==="chore"?"rgba(45,212,191,0.15)":"rgba(96,165,250,0.15)",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:16}}>{task.type==="chore"?emojis.chore:emojis.homework}</Text></View>
            <View style={{flex:1}}><Text style={{fontSize:13,fontFamily:F.b,color:task.approved?"#6b7280":C.t,textDecorationLine:task.approved?"line-through":"none"}}>{task.label}</Text><View style={{flexDirection:"row",alignItems:"center",gap:6,marginTop:1}}><Text style={{fontSize:10,fontFamily:F.b,color:sc}}>{sl}</Text>{task.recurring?<Text style={{fontSize:9,fontFamily:F.xb,color:"#60a5fa"}}>🔄 {fmtR(task.recurring)}</Text>:null}{task.overdue?<Text style={{fontSize:9,fontFamily:F.xb,color:C.r}}>⚠️ overdue</Text>:null}</View></View>
          </View>{cs&&<Text style={{fontSize:10,fontFamily:F.xb,color:C.p}}>{io?"CLOSE":"SUBMIT"}</Text>}
        </TouchableOpacity>
        {task.rejectionReason&&!task.proofSubmitted&&<View style={{marginTop:8,padding:10,borderRadius:10,backgroundColor:"rgba(239,68,68,0.08)",borderLeftWidth:3,borderLeftColor:"rgba(239,68,68,0.4)"}}><Text style={{fontSize:11,color:"#fca5a5",fontFamily:F.r}}><Text style={{fontFamily:F.xb}}>Note:</Text> {task.rejectionReason}</Text></View>}
        {io&&cs&&<View style={{marginTop:12,paddingTop:12,borderTopWidth:1,borderTopColor:"rgba(255,255,255,0.06)"}}><PhotoProof photo={pp} onChange={setPp}/><DI value={pt2} onChangeText={setPt2} placeholder="Describe what you did..." style={{marginBottom:8}}/><Btn onPress={()=>sub(task.id)} disabled={uploading} style={{paddingVertical:11,backgroundColor:(pt2.trim()||pp)?C.dp:"rgba(255,255,255,0.06)"}}>{uploading?<View style={{flexDirection:"row",alignItems:"center",gap:8}}><ActivityIndicator color="#fff" size="small"/><Text style={{fontFamily:F.xb,fontSize:13,color:"#fff"}}>Uploading...</Text></View>:<Text style={{fontFamily:F.xb,fontSize:13,color:"#fff"}}>📤 Send Proof</Text>}</Btn></View>}
      </Cd>;})}
    {myPersG.length>0&&<View style={{marginTop:8,marginBottom:16}}><SH>🎯 Personal Goals</SH>{myPersG.map(g=>{const cd=goalCountdown(g.deadline);return<Cd key={g.id} style={{borderColor:"rgba(45,212,191,0.12)",marginBottom:8}}><Text style={{fontSize:14,fontFamily:F.b,color:"#2dd4bf"}}>{g.title}</Text>{g.description?<Text style={{fontSize:12,color:C.ts,marginTop:3,fontFamily:F.r}}>{g.description}</Text>:null}{g.deadline?<View style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:3}}><Text style={{fontSize:11,color:C.tm,fontFamily:F.r}}>📅 {fD(g.deadline)}</Text>{cd&&<Text style={{fontSize:10,fontFamily:F.xb,color:cd.color}}>⏳ {cd.text}</Text>}</View>:null}{g.milestones?.map((m,i)=><View key={i} style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:4}}><Text style={{fontSize:12}}>{m.done?"✅":"⬜"}</Text><Text style={{fontSize:12,color:m.done?C.g:C.tm,fontFamily:F.r}}>{m.text}</Text></View>)}</Cd>})}</View>}
    {myFamG.length>0&&<View style={{marginBottom:16}}><SH>👨‍👩‍👧‍👦 Family Goals</SH>{myFamG.map(g=>{const cd=goalCountdown(g.deadline);return<Cd key={g.id} style={{borderColor:"rgba(45,212,191,0.12)",marginBottom:8}}><Text style={{fontSize:14,fontFamily:F.b,color:"#2dd4bf"}}>{g.title}</Text>{g.description?<Text style={{fontSize:12,color:C.ts,marginTop:3,fontFamily:F.r}}>{g.description}</Text>:null}{g.deadline?<View style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:3}}><Text style={{fontSize:11,color:C.tm,fontFamily:F.r}}>📅 {fD(g.deadline)}</Text>{cd&&<Text style={{fontSize:10,fontFamily:F.xb,color:cd.color}}>⏳ {cd.text}</Text>}</View>:null}{g.milestones?.map((m,i)=><View key={i} style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:4}}><Text style={{fontSize:12}}>{m.done?"✅":"⬜"}</Text><Text style={{fontSize:12,color:m.done?C.g:C.tm,fontFamily:F.r}}>{m.text}</Text></View>)}</Cd>})}</View>}
    {myRewards.length>0&&<View style={{marginBottom:16}}><SH>🎁 Rewards</SH>{myRewards.map(r=>{const canClaim=myStars>=r.cost;const pct=Math.min(100,Math.round((myStars/r.cost)*100));return<Cd key={r.id} style={{borderColor:canClaim?"rgba(52,211,153,0.2)":"rgba(255,255,255,0.06)",backgroundColor:canClaim?"rgba(52,211,153,0.06)":C.cd,marginBottom:8}}>
      <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}><Text style={{fontSize:14,fontFamily:F.b,color:canClaim?C.g:C.t}}>{r.title}</Text><Text style={{fontSize:12,fontFamily:F.xb,color:canClaim?C.g:C.y}}>⭐ {r.cost}</Text></View>
      <View style={{height:6,borderRadius:99,backgroundColor:"rgba(255,255,255,0.06)",marginTop:8,overflow:"hidden"}}><View style={{height:"100%",borderRadius:99,width:`${pct}%`,backgroundColor:canClaim?C.g:C.y}}/></View>
      {canClaim?<Btn onPress={()=>{hap.success();addCelebGlobal({msg:"Reward Claimed!",sub:`You earned "${r.title}"! 🎁`,childId:child.id});sendCloudNotif("🎁 Reward Claimed!",`${child.name} claimed "${r.title}"!`,"handler",child.id);setStars(p=>({...p,[child.id]:(p[child.id]||0)-r.cost}));setRewards(p=>p.map(x=>x.id===r.id?{...x,claimedByKids:[...(x.claimedByKids||[]),child.id]}:x));}} style={{marginTop:10,paddingVertical:10,backgroundColor:C.dg}}>🎁 Claim Reward!</Btn>
      :<Text style={{fontSize:10,fontFamily:F.s,color:C.tm,marginTop:4}}>{r.cost-myStars} more stars needed</Text>}
    </Cd>})}</View>}
    <TouchableOpacity onPress={()=>Linking.openURL("https://choreguard.netlify.app/guide")} style={{marginTop:16,marginBottom:8,alignItems:"center"}}><Text style={{color:"#60a5fa",fontFamily:F.s,fontSize:12}}>📖 User Guide</Text></TouchableOpacity>
  </ScrollView>
  </KeyboardAvoidingView></View>;}

// ── Parent View ──
function PV({kids,setKids,tasks,setTasks,goals,setGoals,ulk,setUlk,emojis,setEmojis,role,onNewDay,customApps,setCustomApps,streaks,stars,setStars,rewards,setRewards,familyCode,onSignOut,onCeleb,isChildDevice:icd,onBack}){
  const prm=getPerms(role);const rl=getRole(role);
  const[modal,setModal]=useState(null);const[sk2,setSk2]=useState(kids[0]?.id);const[et2,setEt2]=useState(null);
  const[pinStep,setPinStep]=useState("current");const[pinInput,setPinInput]=useState("");const[newPin,setNewPin]=useState("");const[pinErr,setPinErr]=useState("");
  const[ct,setCt]=useState("");const[cty,setCty]=useState("chore");const[crc,setCrc]=useState("");
  const[rjt,setRjt]=useState(null);const[rjr,setRjr]=useState("");const[ls,setLs]=useState("");const[lt,setLt]=useState("chores");const[ppv,setPpv]=useState(null);
  const[gt,setGt]=useState("");const[gd3,setGd3]=useState("");const[gdl,setGdl]=useState("");const[gms,setGms]=useState("");const[gk,setGk]=useState("all");const[eg,setEg]=useState(null);
  const[cn,setCn]=useState("");const[ce,setCe]=useState("🧒");const[cb3,setCb3]=useState("");const[cbt,setCbt]=useState("");const[ec,setEc]=useState(null);const[sc2,setSc2]=useState(false);const[appCat,setAppCat]=useState("Social");const[caName,setCaName]=useState("");const[caEmoji,setCaEmoji]=useState("📱");const[appSearch,setAppSearch]=useState("");
  const[rn,setRn]=useState("");const[rc,setRc]=useState("");const[rk,setRk]=useState("all");
  const ins=useSafeAreaInsets();
  const sk=sortK(kids);const kt=tasks.filter(t=>t.childId===sk2&&!t.removed);const pdt=kt.filter(t=>t.proofSubmitted&&!t.approved);const adt=kt.filter(t=>t.approved);const tdt=kt.filter(t=>!t.proofSubmitted&&!t.approved);
  const aa=kt.length>0&&kt.every(t=>t.approved);const iku=!!ulk[sk2];const sko=kids.find(k=>k.id===sk2);
  // Auto-unlock ALL kids whose tasks are all approved (skip if past bedtime)
  useEffect(()=>{
    const now=new Date();const nowMin=now.getHours()*60+now.getMinutes();
    kids.forEach(k=>{
      const kt2=tasks.filter(t=>t.childId===k.id&&!t.removed);
      const allDone=kt2.length>0&&kt2.every(t=>t.approved);
      let pastBedtime=false;
      if(k.bedtime){const[bh,bm]=k.bedtime.split(":").map(Number);pastBedtime=nowMin>=bh*60+bm;}
      if(allDone&&!ulk[k.id]&&!pastBedtime){
        setUlk(p=>({...p,[k.id]:true}));hap.success();
        sendLocalNotif("🎉 All Tasks Done!",`${k.name}'s apps are unlocked!`);
        sendCloudNotif("🎉 Apps Unlocked!","All your tasks are done! Your apps are unlocked! 🎮","child",k.id,"unshield");
        addCelebGlobal({msg:"Apps Unlocked!",sub:`Great job ${k.name}! 🎮`,childId:k.id});
        if(icd&&ScreenLock){_shieldLocked=true;ScreenLock.unshieldApps().catch(()=>{});setTimeout(()=>{_shieldLocked=false;},3000);}
      }
    });
  },[tasks,ulk]);
  const appr=tid=>{const t=tasks.find(x=>x.id===tid);if(t){setStars(p=>({...p,[t.childId]:(p[t.childId]||0)+1}));const kid=kids.find(k=>k.id===t.childId);sendLocalNotif("✅ Task Approved",`${kid?.name||"Child"}'s "${t.label}" was approved!`);sendCloudNotif("✅ Task Approved",`Your task "${t.label}" was approved! ⭐`,"child",t.childId);}setTasks(p=>p.map(t=>t.id===tid?{...t,approved:true}:t));hap.success();};
  const rej=tid=>{const t=tasks.find(x=>x.id===tid);sendCloudNotif("📝 Task Sent Back",`Your task "${t?.label||""}" needs to be redone.`,"child",t?.childId);setTasks(p=>p.map(t=>t.id===tid?{...t,done:false,proofSubmitted:false,proofText:"",proofPhoto:null,rejectionReason:rjr.trim()||"Please redo."}:t));hap.warning();setRjt(null);setRjr("");Keyboard.dismiss();};
  const rmt=tid=>setTasks(p=>p.map(t=>t.id===tid?{...t,removed:true}:t));
  const clrd=()=>setTasks(p=>p.map(t=>(t.childId===sk2&&t.approved)?{...t,removed:true}:t));
  const addL=item=>{if(kt.some(t=>t.label===item&&!t.approved))return;hap.light();setTasks(p=>[...p,{id:uid(),label:item,type:lt==="chores"?"chore":"homework",childId:sk2,done:false,proofSubmitted:false,approved:false,proofText:"",proofPhoto:null,rejectionReason:null,removed:false,recurring:crc||null,overdue:false}]);};
  const addC=()=>{if(!ct.trim())return;hap.light();setTasks(p=>[...p,{id:uid(),label:ct.trim(),type:cty,childId:sk2,done:false,proofSubmitted:false,approved:false,proofText:"",proofPhoto:null,rejectionReason:null,removed:false,recurring:crc||null,overdue:false}]);setCt("");Keyboard.dismiss();};
  const saveG=()=>{if(!gt.trim())return;hap.med();const ms=gms.split("\n").filter(s=>s.trim()).map(s=>({text:s.trim(),done:false}));if(eg){const om=eg.milestones||[];const nm=ms.map(m=>{const o=om.find(x=>x.text===m.text);return o?{...m,done:o.done}:m;});setGoals(p=>p.map(g=>g.id===eg.id?{...g,title:gt.trim(),description:gd3.trim(),deadline:gdl,childId:gk==="all"?null:Number(gk),milestones:nm}:g));}else{setGoals(p=>[...p,{id:uid(),title:gt.trim(),description:gd3.trim(),deadline:gdl,childId:gk==="all"?null:Number(gk),milestones:ms}]);}setGt("");setGd3("");setGdl("");setGms("");setGk("all");setEg(null);Keyboard.dismiss();};
  const startEG=(g)=>{setGt(g.title);setGd3(g.description||"");setGdl(g.deadline||"");setGms((g.milestones||[]).map(m=>m.text).join("\n"));setGk(g.childId?String(g.childId):"all");setEg(g);setModal("goal");};
  const togMs=(gid,mi)=>{hap.tap();setGoals(p=>p.map(g=>g.id===gid?{...g,milestones:g.milestones.map((m,i)=>i===mi?{...m,done:!m.done}:m)}:g));};
  const addKid=()=>{if(!cn.trim())return;const nk={id:uid(),name:cn.trim(),emoji:ce,birthday:cb3||null,bedtime:cbt||null,lockedApps:["youtube","tiktok","roblox","minecraft","instagram"],alwaysAllowed:["messages","phone","facetime"]};setKids(p=>sortK([...p,nk]));if(!sk2)setSk2(nk.id);setCn("");setCe("🧒");setCb3("");setCbt("");setModal(null);};
  const updKid=()=>{if(!ec)return;setKids(p=>sortK(p.map(k=>k.id===ec.id?{...ec}:k)));setEc(null);setModal(null);};
  const rmKid=cid=>{setKids(p=>p.filter(k=>k.id!==cid));setTasks(p=>p.filter(t=>t.childId!==cid));if(sk2===cid)setSk2(kids.find(k=>k.id!==cid)?.id||null);setEc(null);setModal(null);};
  const togUlk=()=>{const willUnlock=!ulk[sk2];setUlk(p=>({...p,[sk2]:willUnlock}));if(willUnlock){hap.success();sendLocalNotif("🔓 Apps Unlocked",`${sko?.name}'s apps are now unlocked!`);sendCloudNotif("🔓 Apps Unlocked!","Your apps are now unlocked! Open ChoreGuard to use them. 🎮","child",sk2,"unshield");addCelebGlobal({msg:"Apps Unlocked!",sub:`Great job ${sko?.name}! 🎮`,childId:sk2});if(icd&&ScreenLock){_shieldLocked=true;ScreenLock.unshieldApps().catch(()=>{});setTimeout(()=>{_shieldLocked=false;},3000);}}else{hap.heavy();sendCloudNotif("🔒 Apps Locked","Your apps have been locked. Complete your tasks to unlock!","child",sk2,"shield");if(icd&&ScreenLock&&!_shieldLocked)ScreenLock.shieldApps(sko?.name||"Champ").catch(()=>{});}};
  const togAppLock=(appId)=>{hap.tap();setKids(p=>p.map(k=>{if(k.id!==sk2)return k;const la=[...(k.lockedApps||[])];const aa2=[...(k.alwaysAllowed||[])];const inL=la.includes(appId);const inA=aa2.includes(appId);if(inL)return{...k,lockedApps:la.filter(x=>x!==appId)};if(inA)return{...k,alwaysAllowed:aa2.filter(x=>x!==appId),lockedApps:[...la,appId]};return{...k,lockedApps:[...la,appId]};}));};
  const togAppAllow=(appId)=>{hap.tap();setKids(p=>p.map(k=>{if(k.id!==sk2)return k;const la=[...(k.lockedApps||[])];const aa2=[...(k.alwaysAllowed||[])];const inA=aa2.includes(appId);if(inA)return{...k,alwaysAllowed:aa2.filter(x=>x!==appId)};return{...k,alwaysAllowed:[...aa2,appId],lockedApps:la.filter(x=>x!==appId)};}));};
  const ubd=kids.filter(k=>k.birthday).map(k=>{const bd=pL(k.birthday);if(!bd)return null;const nx=new Date(NOW.getFullYear(),bd.getMonth(),bd.getDate());if(nx<NOW)nx.setFullYear(nx.getFullYear()+1);return{...k,du:Math.ceil((nx-NOW)/864e5)};}).filter(Boolean).filter(k=>k.du<=30).sort((a,b)=>a.du-b.du);
  const flib=(lt==="chores"?CL:HL).filter(i=>i.toLowerCase().includes(ls.toLowerCase()));
  const ekeys=[{key:"shield",label:"App Logo"},{key:"chore",label:"Chore Icon"},{key:"homework",label:"Homework Icon"},{key:"lock",label:"Lock Icon"},{key:"celebration",label:"Celebration"}];

  return<KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1,backgroundColor:C.pb}}><ScrollView contentContainerStyle={{paddingTop:ins.top+12,paddingBottom:100,paddingHorizontal:20}} keyboardShouldPersistTaps="handled">
    {icd&&onBack&&<TouchableOpacity onPress={onBack} style={{marginBottom:8}}><Text style={{color:C.p,fontFamily:F.b,fontSize:13}}>← Back to Kid View</Text></TouchableOpacity>}
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:4}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:8}}><Text style={{fontSize:24}}>{rl.emoji}</Text><Text style={{fontFamily:F.d,fontSize:22,color:C.g}}>{rl.name}</Text></View>
      <View style={{flexDirection:"row",gap:6}}><TouchableOpacity onPress={()=>setModal("cal")} style={{width:36,height:36,borderRadius:10,backgroundColor:"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center",borderWidth:1.5,borderColor:C.cb}}><CalIcon size={20}/></TouchableOpacity>{prm.customize&&<TouchableOpacity onPress={()=>setModal("emj")} style={{width:36,height:36,borderRadius:10,backgroundColor:"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center",borderWidth:1.5,borderColor:C.cb}}><Text style={{fontSize:16}}>⚙️</Text></TouchableOpacity>}</View>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginVertical:12}}>{sk.map(k=><TouchableOpacity key={k.id} onPress={()=>setSk2(k.id)} style={{flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:14,paddingVertical:8,borderRadius:12,marginRight:8,backgroundColor:sk2===k.id?"rgba(59,130,246,0.15)":C.cd,borderWidth:1.5,borderColor:sk2===k.id?"rgba(59,130,246,0.3)":C.cb}}><Text style={{fontSize:18}}>{k.emoji}</Text><Text style={{fontFamily:F.b,fontSize:12,color:C.t}}>{k.name}</Text>{ulk[k.id]?<Text style={{fontSize:10}}>🟢</Text>:<Text style={{fontSize:10}}>🔒</Text>}</TouchableOpacity>)}{prm.addKids&&<TouchableOpacity onPress={()=>{setCn("");setCe("🧒");setCb3("");setCbt("");setModal("child");}} style={{paddingHorizontal:14,paddingVertical:8,borderRadius:12,backgroundColor:"rgba(52,211,153,0.1)",borderWidth:1.5,borderColor:"rgba(52,211,153,0.2)"}}><Text style={{fontFamily:F.xb,fontSize:12,color:C.g}}>+ Add</Text></TouchableOpacity>}</ScrollView>
    {ubd.map(k=><View key={k.id} style={{flexDirection:"row",alignItems:"center",gap:10,padding:10,borderRadius:12,backgroundColor:"rgba(244,114,182,0.08)",borderWidth:1.5,borderColor:"rgba(244,114,182,0.15)",marginBottom:6}}><Text style={{fontSize:22}}>🎂</Text><View><Text style={{fontSize:13,fontFamily:F.b,color:"#f9a8d4"}}>{k.name}'s birthday {k.du===0?"is today!":k.du===1?"is tomorrow!":`in ${k.du} days!`}</Text><Text style={{fontSize:11,color:C.tm,fontFamily:F.r}}>{fD(k.birthday)}</Text></View></View>)}
    {/* Role info */}
    {role!=="parent"&&<View style={{padding:10,borderRadius:12,backgroundColor:"rgba(124,58,237,0.06)",borderWidth:1.5,borderColor:"rgba(59,130,246,0.12)",marginBottom:10,flexDirection:"row",alignItems:"center",gap:10}}>
      <Text style={{fontSize:22}}>{rl.emoji}</Text>
      <View style={{flex:1}}><Text style={{fontSize:12,fontFamily:F.xb,color:"#60a5fa"}}>Signed in as {rl.name}</Text>
        <Text style={{fontSize:10,fontFamily:F.r,color:C.tm,marginTop:2}}>You can: {[prm.addTasks&&"add tasks",prm.approveReject&&"approve/reject",prm.lockUnlock&&"lock/unlock",prm.manageGoals&&"manage goals",prm.setRecurring&&"set recurring"].filter(Boolean).join(", ")}</Text>
      </View>
    </View>}
    <Cd style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderColor:iku?"rgba(34,197,94,0.25)":C.cb,backgroundColor:iku?"rgba(34,197,94,0.08)":C.cd,marginBottom:12}}><View><Text style={{fontSize:13,fontFamily:F.xb,color:iku?C.g:C.r}}>{iku?"🟢 Unlocked":"🔴 Locked"} for {sko?.name}</Text><Text style={{fontSize:11,color:C.tm,fontFamily:F.s,marginTop:2}}>{adt.length}/{kt.length} approved</Text></View><Btn onPress={togUlk} style={{paddingHorizontal:16,paddingVertical:9,backgroundColor:iku?"rgba(239,68,68,0.15)":C.dg,borderWidth:iku?1.5:0,borderColor:"rgba(239,68,68,0.3)"}} ts={{color:iku?C.r:"#fff"}}>{iku?`${emojis.lock} Lock`:"🔓 Unlock"}</Btn></Cd>
    {icd&&SL.available&&<Cd style={{borderColor:"rgba(59,130,246,0.2)",backgroundColor:"rgba(124,58,237,0.06)",marginBottom:12}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
        <View><Text style={{fontSize:13,fontFamily:F.xb,color:C.p}}>🔐 Device Screen Lock</Text>
        <Text style={{fontSize:11,color:C.tm,fontFamily:F.s,marginTop:2}}>Manage which apps are blocked on this device</Text></View>
      </View>
      <View style={{flexDirection:"row",gap:8,marginTop:10}}>
        <Btn onPress={async()=>{const r=await SL.checkAuth();if(r!=="approved"){const a=await SL.requestAuth();if(a!=="authorized"){Alert.alert("Setup Required","Screen Time permission is needed to lock apps.");return;}}const p=await SL.showPicker();if(p.count>=0){hap.success();sendLocalNotif("🔐 Apps Updated",`${p.count} apps are now managed.`);if(!iku&&ScreenLock&&!_shieldLocked)ScreenLock.shieldApps(sko?.name||"Champ").catch(()=>{});}}} style={{flex:1,paddingVertical:10,backgroundColor:C.dp}}>📱 Select Apps to Lock</Btn>
        <Btn onPress={()=>{if(ScreenLock){_shieldLocked=true;ScreenLock.unshieldApps().catch(()=>{});setTimeout(()=>{_shieldLocked=false;},3000);}setUlk(p=>({...p,[sk2]:true}));hap.success();sendLocalNotif("🔓 Shield Cleared","All app shields removed from this device.");}} style={{paddingHorizontal:14,paddingVertical:10,backgroundColor:"rgba(239,68,68,0.15)",borderWidth:1.5,borderColor:"rgba(239,68,68,0.2)"}} ts={{color:C.r}}>Clear All</Btn>
      </View>
    </Cd>}
    <View style={{flexDirection:"row",gap:8,marginBottom:8}}>{prm.addTasks&&<Btn onPress={()=>{setCrc("");setModal("tasks");}} style={{flex:1,paddingVertical:12,backgroundColor:"#3b82f6"}}>➕ Tasks</Btn>}{prm.manageGoals&&<Btn onPress={()=>{setEg(null);setGt("");setGd3("");setGdl("");setGms("");setGk("all");setModal("goal");}} style={{flex:1,paddingVertical:12,backgroundColor:"#0d9488"}}>🎯 Goals</Btn>}{prm.manageGoals&&<Btn onPress={()=>{setRn("");setRc("");setRk("all");setModal("rewards");}} style={{flex:1,paddingVertical:12,backgroundColor:"#7c3aed"}}>🎁 Rewards</Btn>}</View>
    {/* Streaks + Stars for selected kid */}
    {sko&&<View style={{flexDirection:"row",gap:8,marginBottom:12}}>
      <View style={{flex:1,flexDirection:"row",alignItems:"center",gap:8,padding:10,borderRadius:12,backgroundColor:"rgba(251,146,60,0.06)",borderWidth:1.5,borderColor:"rgba(251,146,60,0.12)"}}>
        <Text style={{fontSize:20}}>{(streaks[sk2]||{}).current>0?"🔥":"❄️"}</Text>
        <View><Text style={{fontSize:14,fontFamily:F.bl,color:(streaks[sk2]||{}).current>0?"#fb923c":C.td}}>{(streaks[sk2]||{}).current||0}</Text><Text style={{fontSize:9,fontFamily:F.xb,color:C.tm}}>Streak{(streaks[sk2]||{}).best>0?` (Best: ${(streaks[sk2]||{}).best})`:""}</Text></View>
      </View>
      <View style={{flex:1,flexDirection:"row",alignItems:"center",gap:8,padding:10,borderRadius:12,backgroundColor:"rgba(251,191,36,0.06)",borderWidth:1.5,borderColor:"rgba(45,212,191,0.12)"}}>
        <Text style={{fontSize:20}}>⭐</Text>
        <View><Text style={{fontSize:14,fontFamily:F.bl,color:C.y}}>{stars[sk2]||0}</Text><Text style={{fontSize:9,fontFamily:F.xb,color:C.tm}}>Stars</Text></View>
      </View>
    </View>}
    {/* Bedtime display + New Day */}
    <View style={{flexDirection:"row",gap:8,marginBottom:12}}>
      {sko?.bedtime?<View style={{flex:1,padding:10,borderRadius:12,backgroundColor:"rgba(59,130,246,0.08)",borderWidth:1.5,borderColor:"rgba(59,130,246,0.15)",flexDirection:"row",alignItems:"center",gap:8}}>
        <Text style={{fontSize:18}}>🌙</Text><View><Text style={{fontSize:11,fontFamily:F.b,color:"#60a5fa"}}>Bedtime for {sko.name}</Text><Text style={{fontSize:12,fontFamily:F.xb,color:C.t}}>{(()=>{const[h,m]=sko.bedtime.split(":").map(Number);return h===0?"12:"+String(m).padStart(2,"0")+" AM":h<12?h+":"+String(m).padStart(2,"0")+" AM":h===12?"12:"+String(m).padStart(2,"0")+" PM":(h-12)+":"+String(m).padStart(2,"0")+" PM";})()}</Text></View>
      </View>:null}
      {prm.newDay&&<Btn onPress={()=>{Alert.alert("New Day","This will lock all apps, roll over unfinished tasks as overdue, and regenerate recurring tasks.",[{text:"Cancel",style:"cancel"},{text:"Start New Day",onPress:onNewDay}]);}} style={{paddingVertical:10,paddingHorizontal:14,backgroundColor:"rgba(45,212,191,0.1)",borderWidth:1.5,borderColor:"rgba(45,212,191,0.2)"}} ts={{color:C.y}}>🌅 New Day</Btn>}
    </View>
    {sko&&prm.editKids&&<TouchableOpacity onPress={()=>{setEc({...sko});setModal("editC");}} style={{marginBottom:16}}><Text style={{color:C.tm,fontSize:11,fontFamily:F.b}}>✏️ Edit {sko.name}</Text></TouchableOpacity>}

    {pdt.length>0&&<View style={{marginBottom:16}}><SH>⏳ Pending ({pdt.length})</SH>{pdt.map(task=><Cd key={task.id} style={{borderColor:"rgba(45,212,191,0.15)",backgroundColor:"rgba(251,191,36,0.06)",marginBottom:8}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:10,marginBottom:8}}><View style={{width:32,height:32,borderRadius:8,backgroundColor:task.type==="chore"?"rgba(45,212,191,0.15)":"rgba(96,165,250,0.15)",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:16}}>{task.type==="chore"?emojis.chore:emojis.homework}</Text></View><View style={{flex:1}}><Text style={{fontSize:13,fontFamily:F.b,color:C.t}}>{task.label}</Text><View style={{flexDirection:"row",gap:6}}><Text style={{fontSize:10,fontFamily:F.s,color:C.y}}>Proof submitted</Text>{task.recurring?<Text style={{fontSize:9,fontFamily:F.xb,color:"#60a5fa"}}>🔄 {fmtR(task.recurring)}</Text>:null}</View></View><TouchableOpacity onPress={()=>rmt(task.id)}><Text style={{fontSize:14,color:C.td}}>🗑️</Text></TouchableOpacity></View>
      {task.proofPhoto&&<TouchableOpacity onPress={()=>setPpv(task.proofPhoto)}><Image source={{uri:task.proofPhoto}} style={{width:"100%",height:160,borderRadius:12,borderWidth:2,borderColor:"rgba(45,212,191,0.15)",marginBottom:8}}/></TouchableOpacity>}
      {task.proofText?<View style={{backgroundColor:"rgba(255,255,255,0.04)",borderRadius:10,padding:10,borderLeftWidth:3,borderLeftColor:"rgba(251,191,36,0.3)",marginBottom:10}}><Text style={{fontSize:12,color:"#c4c4e0",fontFamily:F.r,fontStyle:"italic"}}>"{task.proofText}"</Text></View>:null}
      {rjt===task.id?<View><Text style={{fontSize:11,fontFamily:F.b,color:C.r,marginBottom:6}}>Reason:</Text><DI value={rjr} onChangeText={setRjr} placeholder="e.g. Room still messy..." style={{backgroundColor:"rgba(239,68,68,0.06)",borderColor:"rgba(239,68,68,0.2)",color:"#fca5a5",marginBottom:8}}/><View style={{flexDirection:"row",gap:6}}><Btn onPress={()=>rej(task.id)} style={{flex:1,paddingVertical:9,backgroundColor:"rgba(239,68,68,0.15)",borderWidth:1.5,borderColor:"rgba(239,68,68,0.25)"}} ts={{color:C.r}}>↩️ Send Back</Btn><Btn onPress={()=>{setRjt(null);setRjr("");}} style={{paddingHorizontal:14,paddingVertical:9,backgroundColor:"rgba(255,255,255,0.06)",borderWidth:1.5,borderColor:C.cb}} ts={{color:C.ts}}>Cancel</Btn></View></View>
      :<View style={{flexDirection:"row",gap:6}}><Btn onPress={()=>appr(task.id)} style={{flex:1,paddingVertical:9,backgroundColor:C.dg}}>✅ Approve</Btn><Btn onPress={()=>setRjt(task.id)} style={{flex:1,paddingVertical:9,backgroundColor:"rgba(239,68,68,0.1)",borderWidth:1.5,borderColor:"rgba(239,68,68,0.2)"}} ts={{color:C.r}}>↩️ Send Back</Btn></View>}
    </Cd>)}</View>}
    {adt.length>0&&<View style={{marginBottom:16}}><View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:12}}><SH>✅ Done ({adt.length})</SH><View style={{flexDirection:"row",gap:10}}><TouchableOpacity onPress={()=>setSc2(!sc2)}><Text style={{fontSize:11,fontFamily:F.b,color:C.tm}}>{sc2?"Hide":"Show"}</Text></TouchableOpacity><TouchableOpacity onPress={clrd}><Text style={{fontSize:11,fontFamily:F.b,color:C.r}}>Clear</Text></TouchableOpacity></View></View>{sc2&&adt.map(t=><View key={t.id} style={{flexDirection:"row",alignItems:"center",gap:10,padding:10,borderRadius:12,backgroundColor:"rgba(34,197,94,0.06)",borderWidth:1.5,borderColor:"rgba(34,197,94,0.12)",marginBottom:6}}><Text style={{fontSize:16}}>✅</Text><Text style={{flex:1,fontSize:13,fontFamily:F.b,color:"#6b7280",textDecorationLine:"line-through"}}>{t.label}</Text><TouchableOpacity onPress={()=>rmt(t.id)}><Text style={{fontSize:13,color:C.td}}>🗑️</Text></TouchableOpacity></View>)}</View>}
    {tdt.length>0&&<View style={{marginBottom:16}}><SH>📋 To Do ({tdt.length})</SH>{tdt.map(t=><View key={t.id} style={{flexDirection:"row",alignItems:"center",gap:10,padding:10,borderRadius:12,backgroundColor:t.overdue?"rgba(239,68,68,0.06)":"rgba(255,255,255,0.03)",borderWidth:1.5,borderColor:t.overdue?"rgba(239,68,68,0.12)":"rgba(255,255,255,0.05)",marginBottom:6}}><Text style={{fontSize:16,opacity:0.4}}>{t.type==="chore"?emojis.chore:emojis.homework}</Text><View style={{flex:1}}><Text style={{fontSize:13,fontFamily:F.s,color:t.overdue?C.r:C.td}}>{t.label}</Text><View style={{flexDirection:"row",gap:6,marginTop:1}}>{t.recurring?<Text style={{fontSize:9,fontFamily:F.xb,color:"#60a5fa"}}>🔄 {fmtR(t.recurring)}</Text>:null}{t.overdue?<Text style={{fontSize:9,fontFamily:F.xb,color:C.r}}>⚠️ overdue</Text>:null}</View></View><TouchableOpacity onPress={()=>rmt(t.id)}><Text style={{fontSize:13,color:C.td}}>🗑️</Text></TouchableOpacity></View>)}</View>}
    {goals.filter(g=>g.childId===sk2).length>0&&<View style={{marginBottom:16}}><SH>🎯 Personal Goals for {sko?.name}</SH>{goals.filter(g=>g.childId===sk2).map(g=>{const cd=goalCountdown(g.deadline);return<Cd key={g.id} style={{borderColor:"rgba(45,212,191,0.12)",marginBottom:8}}><View style={{flexDirection:"row",justifyContent:"space-between"}}><View style={{flex:1}}><Text style={{fontSize:14,fontFamily:F.b,color:"#2dd4bf"}}>{g.title}</Text>{g.description?<Text style={{fontSize:12,color:C.ts,marginTop:3,fontFamily:F.r}}>{g.description}</Text>:null}{g.deadline?<View style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:3}}><Text style={{fontSize:11,color:C.tm,fontFamily:F.r}}>📅 {fD(g.deadline)}</Text>{cd&&<Text style={{fontSize:10,fontFamily:F.xb,color:cd.color}}>⏳ {cd.text}</Text>}</View>:null}</View><View style={{flexDirection:"row",gap:8}}><TouchableOpacity onPress={()=>startEG(g)}><Text style={{fontSize:13}}>✏️</Text></TouchableOpacity><TouchableOpacity onPress={()=>setGoals(p=>p.filter(x=>x.id!==g.id))}><Text style={{fontSize:13,color:C.td}}>🗑️</Text></TouchableOpacity></View></View>{g.milestones?.map((m,i)=><TouchableOpacity key={i} onPress={()=>togMs(g.id,i)} style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:4}}><Text style={{fontSize:12}}>{m.done?"✅":"⬜"}</Text><Text style={{fontSize:12,color:m.done?C.g:C.tm,fontFamily:F.r,textDecorationLine:m.done?"line-through":"none"}}>{m.text}</Text></TouchableOpacity>)}</Cd>})}</View>}
    {goals.filter(g=>!g.childId).length>0&&<View style={{marginBottom:16}}><SH>👨‍👩‍👧‍👦 Family Goals</SH>{goals.filter(g=>!g.childId).map(g=>{const cd=goalCountdown(g.deadline);return<Cd key={g.id} style={{borderColor:"rgba(45,212,191,0.12)",marginBottom:8}}><View style={{flexDirection:"row",justifyContent:"space-between"}}><View style={{flex:1}}><Text style={{fontSize:14,fontFamily:F.b,color:"#2dd4bf"}}>{g.title}</Text>{g.description?<Text style={{fontSize:12,color:C.ts,marginTop:3,fontFamily:F.r}}>{g.description}</Text>:null}{g.deadline?<View style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:3}}><Text style={{fontSize:11,color:C.tm,fontFamily:F.r}}>📅 {fD(g.deadline)}</Text>{cd&&<Text style={{fontSize:10,fontFamily:F.xb,color:cd.color}}>⏳ {cd.text}</Text>}</View>:null}</View><View style={{flexDirection:"row",gap:8}}><TouchableOpacity onPress={()=>startEG(g)}><Text style={{fontSize:13}}>✏️</Text></TouchableOpacity><TouchableOpacity onPress={()=>setGoals(p=>p.filter(x=>x.id!==g.id))}><Text style={{fontSize:13,color:C.td}}>🗑️</Text></TouchableOpacity></View></View>{g.milestones?.map((m,i)=><TouchableOpacity key={i} onPress={()=>togMs(g.id,i)} style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:4}}><Text style={{fontSize:12}}>{m.done?"✅":"⬜"}</Text><Text style={{fontSize:12,color:m.done?C.g:C.tm,fontFamily:F.r,textDecorationLine:m.done?"line-through":"none"}}>{m.text}</Text></TouchableOpacity>)}</Cd>})}</View>}
    {goals.filter(g=>g.childId&&g.childId!==sk2).length>0&&<View style={{marginBottom:16}}><SH>📋 Other Kids' Goals</SH>{goals.filter(g=>g.childId&&g.childId!==sk2).map(g=>{const cd=goalCountdown(g.deadline);return<Cd key={g.id} style={{borderColor:"rgba(255,255,255,0.08)",marginBottom:8}}><View style={{flexDirection:"row",justifyContent:"space-between"}}><View style={{flex:1}}><Text style={{fontSize:14,fontFamily:F.b,color:"#2dd4bf"}}>{g.title}</Text><Text style={{fontSize:10,color:C.tm,marginTop:2,fontFamily:F.r}}>For: {kids.find(k=>k.id===g.childId)?.name||"?"}</Text>{g.deadline?<View style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:3}}><Text style={{fontSize:11,color:C.tm,fontFamily:F.r}}>📅 {fD(g.deadline)}</Text>{cd&&<Text style={{fontSize:10,fontFamily:F.xb,color:cd.color}}>⏳ {cd.text}</Text>}</View>:null}</View><View style={{flexDirection:"row",gap:8}}><TouchableOpacity onPress={()=>startEG(g)}><Text style={{fontSize:13}}>✏️</Text></TouchableOpacity><TouchableOpacity onPress={()=>setGoals(p=>p.filter(x=>x.id!==g.id))}><Text style={{fontSize:13,color:C.td}}>🗑️</Text></TouchableOpacity></View></View>{g.milestones?.map((m,i)=><TouchableOpacity key={i} onPress={()=>togMs(g.id,i)} style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:4}}><Text style={{fontSize:12}}>{m.done?"✅":"⬜"}</Text><Text style={{fontSize:12,color:m.done?C.g:C.tm,fontFamily:F.r,textDecorationLine:m.done?"line-through":"none"}}>{m.text}</Text></TouchableOpacity>)}</Cd>})}</View>}
    <TouchableOpacity onPress={()=>Linking.openURL("https://choreguard.netlify.app/guide")} style={{marginTop:16,marginBottom:8,alignItems:"center"}}><Text style={{color:"#60a5fa",fontFamily:F.s,fontSize:12}}>📖 User Guide</Text></TouchableOpacity>
  </ScrollView>
  <BM visible={modal==="tasks"} onClose={()=>setModal(null)} title="➕ Add Tasks">
    <Text style={{fontSize:11,color:C.ts,fontFamily:F.s,marginBottom:12,textAlign:"center"}}>Tasks are due today — apps stay locked until complete!</Text>
    <Text style={{fontSize:12,color:C.p,fontFamily:F.xb,textTransform:"uppercase",letterSpacing:1.5,marginBottom:8}}>Custom Task</Text>
    <View style={{flexDirection:"row",gap:6,marginBottom:6}}>{["chore","homework"].map(t=><TouchableOpacity key={t} onPress={()=>setCty(t)} style={{flex:1,paddingVertical:7,borderRadius:9,alignItems:"center",backgroundColor:cty===t?(t==="chore"?"rgba(45,212,191,0.15)":"rgba(96,165,250,0.15)"):C.cd,borderWidth:1.5,borderColor:cty===t?(t==="chore"?"rgba(251,191,36,0.3)":"rgba(96,165,250,0.3)"):C.cb}}><Text style={{fontFamily:F.xb,fontSize:11,color:C.t}}>{t==="chore"?`${emojis.chore} Chore`:`${emojis.homework} Homework`}</Text></TouchableOpacity>)}</View>
    {prm.setRecurring&&<><Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>🔄 Frequency</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:8}}>{RECUR_OPTS.map(o=><TouchableOpacity key={o.v} onPress={()=>setCrc(o.v)} style={{paddingHorizontal:12,paddingVertical:6,borderRadius:10,marginRight:6,backgroundColor:crc===o.v?"rgba(59,130,246,0.15)":C.cd,borderWidth:1.5,borderColor:crc===o.v?"rgba(59,130,246,0.3)":C.cb}}><Text style={{color:crc===o.v?"#60a5fa":C.t,fontFamily:F.s,fontSize:12}}>{o.l}</Text></TouchableOpacity>)}</ScrollView></>}
    <View style={{flexDirection:"row",gap:6,marginBottom:16}}><DI value={ct} onChangeText={setCt} placeholder="Type task..." style={{flex:1}}/><Btn onPress={addC} style={{paddingHorizontal:18,backgroundColor:ct.trim()?C.dp:"rgba(255,255,255,0.06)"}} ts={{color:ct.trim()?"#fff":C.td}}>Add</Btn></View>
    <Text style={{fontSize:12,color:C.g,fontFamily:F.xb,textTransform:"uppercase",letterSpacing:1.5,marginBottom:8}}>Library</Text>
    <View style={{flexDirection:"row",gap:6,marginBottom:8}}>{[["chores",`${emojis.chore} Chores`],["homework",`${emojis.homework} Homework`]].map(([v,l])=><TouchableOpacity key={v} onPress={()=>setLt(v)} style={{flex:1,paddingVertical:7,borderRadius:9,alignItems:"center",backgroundColor:lt===v?"rgba(52,211,153,0.12)":C.cd,borderWidth:1.5,borderColor:lt===v?"rgba(52,211,153,0.25)":C.cb}}><Text style={{fontFamily:F.xb,fontSize:11,color:C.t}}>{l}</Text></TouchableOpacity>)}</View>
    {prm.setRecurring&&<><Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>🔄 Frequency</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:8}}>{RECUR_OPTS.map(o=><TouchableOpacity key={o.v} onPress={()=>setCrc(o.v)} style={{paddingHorizontal:12,paddingVertical:6,borderRadius:10,marginRight:6,backgroundColor:crc===o.v?"rgba(59,130,246,0.15)":C.cd,borderWidth:1.5,borderColor:crc===o.v?"rgba(59,130,246,0.3)":C.cb}}><Text style={{color:crc===o.v?"#60a5fa":C.t,fontFamily:F.s,fontSize:12}}>{o.l}</Text></TouchableOpacity>)}</ScrollView></>}
    <DI value={ls} onChangeText={setLs} placeholder="Search..." style={{marginBottom:8}}/>
    {flib.map((item,i)=>{const a=kt.some(t=>t.label===item&&!t.approved);return<TouchableOpacity key={i} onPress={()=>!a&&addL(item)} style={{flexDirection:"row",alignItems:"center",gap:10,padding:10,borderRadius:10,marginBottom:5,backgroundColor:a?"rgba(34,197,94,0.08)":C.cd,borderWidth:1.5,borderColor:a?"rgba(34,197,94,0.15)":C.cb,opacity:a?0.6:1}}><Text style={{fontSize:14}}>{lt==="chores"?emojis.chore:emojis.homework}</Text><Text style={{flex:1,fontSize:12,fontFamily:F.b,color:a?"#6b7280":C.t}}>{item}</Text><Text style={{fontSize:11,fontFamily:F.xb,color:a?C.g:C.p}}>{a?"✓":"+ Add"}</Text></TouchableOpacity>;})}
  </BM>
  <BM visible={modal==="goal"} onClose={()=>{setModal(null);setEg(null);}} title={eg?"✏️ Edit Goal":"🎯 New Goal"}>
    <DI value={gt} onChangeText={setGt} placeholder="Goal title..." style={{marginBottom:8}}/><DI value={gd3} onChangeText={setGd3} placeholder="Description..." multiline style={{marginBottom:8}}/>
    <View style={{flexDirection:"row",alignItems:"center",gap:4,marginBottom:4}}><CalIcon size={12}/><Text style={{fontSize:10,color:C.tm,fontFamily:F.b}}>Deadline</Text></View><InlineDatePicker value={gdl} onSelect={setGdl}/><View style={{height:8}}/>
    <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>Assign to:</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:8}}>{[{v:"all",l:"🏠 Family"},...kids.map(k=>({v:String(k.id),l:`${k.emoji} ${k.name}`}))].map(o=><TouchableOpacity key={o.v} onPress={()=>setGk(o.v)} style={{paddingHorizontal:12,paddingVertical:6,borderRadius:10,marginRight:6,backgroundColor:gk===o.v?"rgba(59,130,246,0.15)":C.cd,borderWidth:1.5,borderColor:gk===o.v?"rgba(59,130,246,0.3)":C.cb}}><Text style={{color:gk===o.v?C.p:C.t,fontFamily:F.s,fontSize:12}}>{o.l}</Text></TouchableOpacity>)}</ScrollView>
    <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>Milestones (one per line)</Text>
    <DI value={gms} onChangeText={setGms} placeholder="e.g. Read 5 books..." multiline allowNewlines style={{marginBottom:8}}/>
    <Btn onPress={saveG} style={{paddingVertical:11,backgroundColor:gt.trim()?C.dp:"rgba(255,255,255,0.06)"}} ts={{color:gt.trim()?"#fff":C.td}}>{eg?"Save Changes":"Create Goal"}</Btn>
  </BM>
  <BM visible={modal==="child"} onClose={()=>setModal(null)} title="👶 Add Child">
    <TouchableOpacity onPress={()=>setModal("childE")} style={{alignSelf:"center",width:72,height:72,borderRadius:18,borderWidth:3,borderColor:"rgba(59,130,246,0.3)",borderStyle:"dashed",alignItems:"center",justifyContent:"center",marginBottom:6}}><Text style={{fontSize:48}}>{ce}</Text></TouchableOpacity>
    <Text style={{textAlign:"center",fontSize:10,color:C.tm,fontFamily:F.s,marginBottom:14}}>Tap to change</Text>
    <DI value={cn} onChangeText={setCn} placeholder="Child's name" style={{marginBottom:10}}/>
    <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>Birthday</Text>
    <InlineDatePicker value={cb3} onSelect={setCb3}/>
    <View style={{height:10}}/>
    <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>Bedtime</Text>
    <InlineBedtime value={cbt} onSelect={setCbt}/>
    <View style={{height:14}}/><Btn onPress={addKid} style={{paddingVertical:12,backgroundColor:cn.trim()?C.dp:"rgba(255,255,255,0.06)"}}>Add Child</Btn>
  </BM>
  <BM visible={modal==="childE"} onClose={()=>setModal("child")} title="Avatar"><EmojiPicker current={ce} onSelect={e=>setCe(e)} onClose={()=>setModal("child")}/></BM>
  <BM visible={modal==="editC"&&!!ec} onClose={()=>{setModal(null);setEc(null);}} title={`✏️ ${ec?.name||""}`}>{ec&&<>
    <TouchableOpacity onPress={()=>setModal("editCE")} style={{alignSelf:"center",width:72,height:72,borderRadius:18,borderWidth:3,borderColor:"rgba(59,130,246,0.3)",borderStyle:"dashed",alignItems:"center",justifyContent:"center",marginBottom:6}}><Text style={{fontSize:48}}>{ec.emoji}</Text></TouchableOpacity>
    <Text style={{textAlign:"center",fontSize:10,color:C.tm,fontFamily:F.s,marginBottom:14}}>Tap to change</Text>
    <DI value={ec.name} onChangeText={v=>setEc({...ec,name:v})} style={{marginBottom:10}}/>
    <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>Birthday</Text>
    <InlineDatePicker value={ec.birthday||""} onSelect={v=>setEc(p=>({...p,birthday:v}))}/>
    <View style={{height:10}}/>
    <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>Bedtime</Text>
    <InlineBedtime value={ec.bedtime||""} onSelect={v=>setEc(p=>({...p,bedtime:v}))}/>
    <View style={{height:14}}/><Btn onPress={updKid} style={{paddingVertical:12,backgroundColor:C.dp,marginBottom:10}}>Save</Btn>
    <Btn onPress={()=>rmKid(ec.id)} style={{paddingVertical:11,backgroundColor:"rgba(239,68,68,0.1)",borderWidth:1.5,borderColor:"rgba(239,68,68,0.2)"}} ts={{color:C.r}}>Remove Child</Btn>
  </>}</BM>
  <BM visible={modal==="editCE"&&!!ec} onClose={()=>setModal("editC")} title="Avatar">{ec&&<EmojiPicker current={ec.emoji} onSelect={e=>setEc(p=>({...p,emoji:e}))} onClose={()=>setModal("editC")}/>}</BM>
  <BM visible={modal==="emj"} onClose={()=>{setModal(null);setEt2(null);}} title="⚙️ Customize">
    {et2?<View><TouchableOpacity onPress={()=>setEt2(null)} style={{marginBottom:10}}><Text style={{color:C.p,fontFamily:F.b,fontSize:12}}>← Back</Text></TouchableOpacity><EmojiPicker current={emojis[et2.key]} onSelect={e=>setEmojis(p=>({...p,[et2.key]:e}))} onClose={()=>setEt2(null)}/></View>
    :<View>{ekeys.map(ek=><TouchableOpacity key={ek.key} onPress={()=>setEt2(ek)} style={{flexDirection:"row",alignItems:"center",gap:12,padding:12,borderRadius:12,marginBottom:6,backgroundColor:C.cd,borderWidth:1.5,borderColor:C.cb}}><Text style={{fontSize:24,width:36,textAlign:"center"}}>{emojis[ek.key]}</Text><Text style={{flex:1,fontSize:13,fontFamily:F.b,color:C.t}}>{ek.label}</Text><Text style={{color:C.td}}>›</Text></TouchableOpacity>)}
      {familyCode?<View style={{marginTop:16,padding:14,borderRadius:14,backgroundColor:"rgba(52,211,153,0.06)",borderWidth:1.5,borderColor:"rgba(52,211,153,0.12)"}}>
        <Text style={{fontSize:10,color:C.tm,fontFamily:F.xb,textTransform:"uppercase",letterSpacing:2,marginBottom:6}}>Family Code</Text>
        <Text style={{fontSize:22,fontFamily:F.bl,color:C.g,textAlign:"center",letterSpacing:3}}>{familyCode}</Text>
        <Text style={{fontSize:10,color:C.tm,fontFamily:F.r,textAlign:"center",marginTop:6}}>Share this code with family members so they can join.</Text>
      </View>:null}
      <Btn onPress={()=>{setPinStep("current");setPinInput("");setNewPin("");setPinErr("");setModal("pin");}} style={{marginTop:16,paddingVertical:12,backgroundColor:"rgba(59,130,246,0.1)",borderWidth:1.5,borderColor:"rgba(59,130,246,0.2)"}} ts={{color:C.p}}>🔐 Change PIN</Btn>
      {onSignOut&&<Btn onPress={()=>Alert.alert("Sign Out","Are you sure you want to sign out?",[{text:"Cancel",style:"cancel"},{text:"Sign Out",style:"destructive",onPress:onSignOut}])} style={{marginTop:10,paddingVertical:12,backgroundColor:"rgba(239,68,68,0.1)",borderWidth:1.5,borderColor:"rgba(239,68,68,0.2)"}} ts={{color:C.r}}>Sign Out</Btn>}
    </View>}
  </BM>
  <BM visible={modal==="apps"} onClose={()=>{setModal(null);setCaName("");setCaEmoji("📱");setAppSearch("");}} title={`📱 Apps for ${sko?.name||""}`}>
    {/* Search */}
    <DI value={appSearch} onChangeText={setAppSearch} placeholder="Search apps..." style={{marginBottom:10}}/>
    {/* Add Custom App */}
    <View style={{padding:12,borderRadius:14,backgroundColor:"rgba(8,145,178,0.06)",borderWidth:1.5,borderColor:"rgba(8,145,178,0.15)",marginBottom:12}}>
      <Text style={{fontSize:12,color:"#06b6d4",fontFamily:F.xb,marginBottom:8}}>➕ Add Custom App</Text>
      <View style={{flexDirection:"row",gap:8,alignItems:"center"}}>
        <TouchableOpacity onPress={()=>setModal("appEmoji")} style={{width:44,height:44,borderRadius:12,backgroundColor:"rgba(255,255,255,0.06)",borderWidth:1.5,borderColor:C.cb,alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:24}}>{caEmoji}</Text></TouchableOpacity>
        <DI value={caName} onChangeText={setCaName} placeholder="App name..." style={{flex:1}}/>
        <Btn onPress={()=>{if(!caName.trim())return;const nid="custom_"+uid();setCustomApps(p=>[...p,{id:nid,n:caName.trim(),i:caEmoji,c:"#3b82f6",cat:"Custom"}]);setCaName("");setCaEmoji("📱");Keyboard.dismiss();}} style={{paddingHorizontal:14,paddingVertical:10,backgroundColor:caName.trim()?C.dp:"rgba(255,255,255,0.06)"}} ts={{color:caName.trim()?"#fff":C.td}}>Add</Btn>
      </View>
    </View>
    {/* Category tabs */}
    {!appSearch&&<ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:12}}>{[...APP_CATS,...(customApps.length>0?["Custom"]:[])].map(cat=><TouchableOpacity key={cat} onPress={()=>setAppCat(cat)} style={{paddingHorizontal:12,paddingVertical:6,borderRadius:10,marginRight:6,backgroundColor:appCat===cat?"rgba(8,145,178,0.15)":C.cd,borderWidth:1.5,borderColor:appCat===cat?"rgba(8,145,178,0.3)":C.cb}}><Text style={{color:appCat===cat?"#06b6d4":C.t,fontFamily:F.s,fontSize:12}}>{cat}</Text></TouchableOpacity>)}</ScrollView>}
    {/* App list */}
    {(()=>{const allA=[...APP_CATALOG,...customApps];const shown=appSearch?allA.filter(a=>a.n.toLowerCase().includes(appSearch.toLowerCase())):allA.filter(a=>a.cat===appCat);return shown.map(app=>{
      const isLocked=(sko?.lockedApps||[]).includes(app.id);const isAllowed=(sko?.alwaysAllowed||[]).includes(app.id);const isCust=app.id.startsWith("custom_");
      return<View key={app.id} style={{flexDirection:"row",alignItems:"center",gap:10,padding:10,borderRadius:12,marginBottom:6,backgroundColor:isLocked?"rgba(239,68,68,0.06)":isAllowed?"rgba(34,197,94,0.06)":C.cd,borderWidth:1.5,borderColor:isLocked?"rgba(239,68,68,0.12)":isAllowed?"rgba(34,197,94,0.12)":C.cb}}>
        <View style={{width:40,height:40,borderRadius:12,backgroundColor:`${app.c}22`,alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:22}}>{app.i}</Text></View>
        <View style={{flex:1}}><Text style={{fontSize:13,fontFamily:F.b,color:C.t}}>{app.n}{isCust?<Text style={{fontSize:10,color:C.tm}}> (custom)</Text>:null}</Text><Text style={{fontSize:10,fontFamily:F.s,color:isLocked?C.r:isAllowed?C.g:C.tm}}>{isLocked?"🔒 Locked until tasks done":isAllowed?"✅ Always available":"Not managed"}</Text></View>
        <View style={{flexDirection:"row",gap:4}}>
          <TouchableOpacity onPress={()=>togAppLock(app.id)} style={{width:34,height:34,borderRadius:10,backgroundColor:isLocked?"rgba(239,68,68,0.2)":"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center",borderWidth:1.5,borderColor:isLocked?"rgba(239,68,68,0.3)":C.cb}}><Text style={{fontSize:14}}>🔒</Text></TouchableOpacity>
          <TouchableOpacity onPress={()=>togAppAllow(app.id)} style={{width:34,height:34,borderRadius:10,backgroundColor:isAllowed?"rgba(34,197,94,0.2)":"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center",borderWidth:1.5,borderColor:isAllowed?"rgba(34,197,94,0.3)":C.cb}}><Text style={{fontSize:14}}>✅</Text></TouchableOpacity>
          {isCust&&<TouchableOpacity onPress={()=>{setCustomApps(p=>p.filter(x=>x.id!==app.id));setKids(p=>p.map(k=>({...k,lockedApps:(k.lockedApps||[]).filter(x=>x!==app.id),alwaysAllowed:(k.alwaysAllowed||[]).filter(x=>x!==app.id)})));}} style={{width:34,height:34,borderRadius:10,backgroundColor:"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center",borderWidth:1.5,borderColor:C.cb}}><Text style={{fontSize:14}}>🗑️</Text></TouchableOpacity>}
        </View>
      </View>;
    });})()}
    {/* Summary */}
    {sko&&<View style={{marginTop:16,padding:14,borderRadius:14,backgroundColor:"rgba(255,255,255,0.03)",borderWidth:1.5,borderColor:C.cb}}>
      <Text style={{fontSize:12,fontFamily:F.xb,color:C.t,marginBottom:8}}>Summary for {sko.name}</Text>
      <Text style={{fontSize:11,fontFamily:F.s,color:C.r,marginBottom:4}}>🔒 Locked ({(sko.lockedApps||[]).length}): {(sko.lockedApps||[]).length>0?[...APP_CATALOG,...customApps].filter(a=>(sko.lockedApps||[]).includes(a.id)).map(a=>a.n).join(", "):"None"}</Text>
      <Text style={{fontSize:11,fontFamily:F.s,color:C.g}}>✅ Always on ({(sko.alwaysAllowed||[]).length}): {(sko.alwaysAllowed||[]).length>0?[...APP_CATALOG,...customApps].filter(a=>(sko.alwaysAllowed||[]).includes(a.id)).map(a=>a.n).join(", "):"None"}</Text>
    </View>}
  </BM>
  <BM visible={modal==="appEmoji"} onClose={()=>setModal("apps")} title="App Icon"><EmojiPicker current={caEmoji} onSelect={e=>setCaEmoji(e)} onClose={()=>setModal("apps")}/></BM>
  <BM visible={modal==="rewards"} onClose={()=>setModal(null)} title="🎁 Rewards">
    <Text style={{fontSize:11,color:C.ts,fontFamily:F.s,marginBottom:12,textAlign:"center"}}>Kids earn ⭐ for each approved task + bonus stars at New Day for completing all tasks.</Text>
    {/* Add reward form */}
    <View style={{padding:12,borderRadius:14,backgroundColor:"rgba(124,58,237,0.06)",borderWidth:1.5,borderColor:"rgba(59,130,246,0.15)",marginBottom:16}}>
      <Text style={{fontSize:12,color:"#3b82f6",fontFamily:F.xb,marginBottom:8}}>➕ Create Reward</Text>
      <DI value={rn} onChangeText={setRn} placeholder="e.g. Ice cream trip, Movie night, $5..." style={{marginBottom:8}}/>
      <View style={{flexDirection:"row",gap:8,alignItems:"center",marginBottom:8}}>
        <Text style={{fontSize:11,color:C.tm,fontFamily:F.b}}>⭐ Cost:</Text>
        <DI value={rc} onChangeText={t=>setRc(t.replace(/[^0-9]/g,""))} placeholder="10" style={{flex:1}}/>
      </View>
      <Text style={{fontSize:10,color:C.tm,fontFamily:F.b,marginBottom:4}}>For:</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:10}}>{[{v:"all",l:"🏠 All kids"},...kids.map(k=>({v:String(k.id),l:`${k.emoji} ${k.name}`}))].map(o=><TouchableOpacity key={o.v} onPress={()=>setRk(o.v)} style={{paddingHorizontal:12,paddingVertical:6,borderRadius:10,marginRight:6,backgroundColor:rk===o.v?"rgba(59,130,246,0.15)":C.cd,borderWidth:1.5,borderColor:rk===o.v?"rgba(59,130,246,0.3)":C.cb}}><Text style={{color:rk===o.v?"#3b82f6":C.t,fontFamily:F.s,fontSize:12}}>{o.l}</Text></TouchableOpacity>)}</ScrollView>
      <Btn onPress={()=>{if(!rn.trim()||!rc)return;setRewards(p=>[...p,{id:uid(),title:rn.trim(),cost:Number(rc),childId:rk==="all"?null:Number(rk),claimedByKids:[]}]);setRn("");setRc("");Keyboard.dismiss();}} style={{paddingVertical:10,backgroundColor:rn.trim()&&rc?"#7c3aed":"rgba(255,255,255,0.06)"}} ts={{color:rn.trim()&&rc?"#fff":C.td}}>Add Reward</Btn>
    </View>
    {/* Active rewards */}
    {rewards.filter(r=>!r.claimed).length>0&&<><SH>🎯 Rewards</SH>{rewards.filter(r=>!r.claimed).map(r=>{
      const cb2=r.claimedByKids||[];const forKids=r.childId?[kids.find(k=>k.id===r.childId)].filter(Boolean):kids;
      const allClaimed=forKids.length>0&&forKids.every(k=>cb2.includes(k.id));
      return<Cd key={r.id} style={{borderColor:allClaimed?"rgba(34,197,94,0.12)":"rgba(59,130,246,0.12)",marginBottom:8}}>
        <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
          <View style={{flex:1}}><Text style={{fontSize:14,fontFamily:F.b,color:allClaimed?"#6b7280":C.t,textDecorationLine:allClaimed?"line-through":"none"}}>{r.title}</Text><Text style={{fontSize:10,color:C.tm,fontFamily:F.s}}>{r.childId?`For: ${kids.find(k=>k.id===r.childId)?.name||"?"}`:"For all kids"} • ⭐ {r.cost} stars</Text></View>
          <TouchableOpacity onPress={()=>setRewards(p=>p.filter(x=>x.id!==r.id))}><Text style={{fontSize:13,color:C.td}}>🗑️</Text></TouchableOpacity>
        </View>
        {forKids.map(k=>{if(!k)return null;const ks=stars[k.id]||0;const alreadyClaimed=cb2.includes(k.id);const canClaim=!alreadyClaimed&&ks>=r.cost;const pct=alreadyClaimed?100:Math.min(100,Math.round((ks/r.cost)*100));
          return<View key={k.id} style={{padding:8,borderRadius:10,backgroundColor:alreadyClaimed?"rgba(34,197,94,0.06)":canClaim?"rgba(52,211,153,0.06)":"rgba(255,255,255,0.03)",borderWidth:1,borderColor:alreadyClaimed?"rgba(34,197,94,0.15)":canClaim?"rgba(52,211,153,0.15)":"rgba(255,255,255,0.04)",marginTop:4}}>
            <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
              <Text style={{fontSize:12,fontFamily:F.b,color:alreadyClaimed?"#6b7280":C.t}}>{k.emoji} {k.name}: {alreadyClaimed?"✅ Claimed":`${ks}/${r.cost} ⭐`}</Text>
              {canClaim&&<Btn onPress={()=>{hap.success();sendLocalNotif("🎁 Reward Granted!",`You granted "${r.title}" to ${k.name}!`);setStars(p=>({...p,[k.id]:(p[k.id]||0)-r.cost}));setRewards(p=>p.map(x=>x.id===r.id?{...x,claimedByKids:[...(x.claimedByKids||[]),k.id]}:x));}} style={{paddingHorizontal:12,paddingVertical:5,backgroundColor:C.dg}} ts={{fontSize:10}}>Grant</Btn>}
            </View>
            {!alreadyClaimed&&<View style={{height:4,borderRadius:99,backgroundColor:"rgba(255,255,255,0.06)",marginTop:4,overflow:"hidden"}}><View style={{height:"100%",borderRadius:99,width:`${pct}%`,backgroundColor:canClaim?C.g:C.y}}/></View>}
          </View>;
        })}
      </Cd>;
    })}</>}
    {rewards.length===0&&<View style={{alignItems:"center",padding:24}}><Text style={{fontSize:32}}>🎁</Text><Text style={{fontSize:12,fontFamily:F.b,color:C.td,marginTop:6}}>No rewards yet! Add one above.</Text></View>}
  </BM>
  <BM visible={modal==="cal"} onClose={()=>setModal(null)} title="Calendar"><CalView tasks={tasks.filter(t=>!t.removed)} goals={goals} kids={kids}/></BM>
  <BM visible={modal==="pin"} onClose={()=>setModal(null)} title="🔐 Change PIN">
    <Text style={{fontSize:13,fontFamily:F.b,color:C.p,textAlign:"center",marginBottom:6}}>{pinStep==="current"?"Enter Current PIN":pinStep==="new"?"Enter New PIN":"Confirm New PIN"}</Text>
    <View style={{flexDirection:"row",gap:12,justifyContent:"center",marginBottom:16,marginTop:8}}>{[0,1,2,3].map(i=><View key={i} style={{width:16,height:16,borderRadius:8,backgroundColor:i<pinInput.length?C.bl:"rgba(255,255,255,0.1)",borderWidth:2,borderColor:pinErr?C.r:"rgba(255,255,255,0.1)"}}/>)}</View>
    {pinErr?<Text style={{color:C.r,fontSize:11,fontFamily:F.b,textAlign:"center",marginBottom:8}}>{pinErr}</Text>:null}
    <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"center",width:240,gap:12,alignSelf:"center"}}>{[1,2,3,4,5,6,7,8,9,null,0,"del"].map((d,i)=>d!==null&&d!=="del"?<TouchableOpacity key={i} delayPressIn={0} activeOpacity={0.5} hitSlop={{top:4,bottom:4,left:4,right:4}} onPress={()=>{if(pinInput.length>=4)return;hap.tap();const n=pinInput+String(d);setPinInput(n);setPinErr("");if(n.length===4){if(pinStep==="current"){if(n===_storedPin){setPinStep("new");setPinInput("");}else{setTimeout(()=>{hap.error();setPinErr("Wrong PIN");setPinInput("");},300);}}else if(pinStep==="new"){setNewPin(n);setPinStep("confirm");setPinInput("");}else if(pinStep==="confirm"){if(n===newPin){_storedPin=n;if(_familyIdRef)fsWrite(`families/${_familyIdRef}/settings/app`,{pin:n});hap.success();setModal(null);sendLocalNotif("🔐 PIN Changed","Your handler PIN has been updated.");}else{setTimeout(()=>{hap.error();setPinErr("PINs don't match");setPinInput("");setPinStep("new");setNewPin("");},300);}}}}} style={{width:62,height:62,borderRadius:14,backgroundColor:"rgba(255,255,255,0.06)",borderWidth:1.5,borderColor:"rgba(255,255,255,0.08)",alignItems:"center",justifyContent:"center"}}><Text style={{color:C.t,fontFamily:F.xb,fontSize:20}}>{d}</Text></TouchableOpacity>:d==="del"?<TouchableOpacity key={i} delayPressIn={0} activeOpacity={0.5} hitSlop={{top:4,bottom:4,left:4,right:4}} onPress={()=>{setPinInput(q=>q.slice(0,-1));setPinErr("");}} style={{width:62,height:62,borderRadius:14,backgroundColor:"rgba(255,255,255,0.04)",borderWidth:1.5,borderColor:"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#888",fontFamily:F.xb,fontSize:13}}>⌫</Text></TouchableOpacity>:<View key={i} style={{width:62,height:62}}/>)}</View>
  </BM>
  <RNModal visible={!!ppv} transparent animationType="fade" onRequestClose={()=>setPpv(null)}><TouchableOpacity activeOpacity={1} onPress={()=>setPpv(null)} style={{flex:1,backgroundColor:"rgba(0,0,0,0.9)",alignItems:"center",justifyContent:"center"}}>{ppv&&<Image source={{uri:ppv}} style={{width:W*0.9,height:W*1.2,borderRadius:16}} resizeMode="contain"/>}</TouchableOpacity></RNModal>
  </KeyboardAvoidingView>;}

// ── Auth Screen ──
function AuthScreen({onAuth}){const[mode,setMode]=useState("signin");const[email,setEmail]=useState("");const[pw,setPw]=useState("");const[err,setErr]=useState("");const[loading,setLoading]=useState(false);const ins=useSafeAreaInsets();
  const go=async()=>{if(!email.trim()||!pw.trim()){setErr("Please fill in all fields.");return;}setErr("");setLoading(true);
    try{if(mode==="signup"){await createUserWithEmailAndPassword(auth,email.trim(),pw);}else{await signInWithEmailAndPassword(auth,email.trim(),pw);}
    }catch(e){const m=e.code==="auth/email-already-in-use"?"Email already in use.":e.code==="auth/invalid-email"?"Invalid email.":e.code==="auth/weak-password"?"Password must be at least 6 characters.":e.code==="auth/invalid-credential"?"Invalid email or password.":e.code==="auth/user-not-found"?"No account found.":e.message;setErr(m);}
    setLoading(false);};
  return<KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1,backgroundColor:C.bg}}><ScrollView contentContainerStyle={{flexGrow:1,alignItems:"center",justifyContent:"center",paddingTop:ins.top+20,paddingBottom:40,paddingHorizontal:32}} keyboardShouldPersistTaps="handled">
    <Text style={{fontSize:56,marginBottom:12}}>🛡️</Text><Text style={{fontFamily:F.d,fontSize:32,color:C.p,marginBottom:4}}>ChoreGuard</Text>
    <Text style={{color:C.ts,fontFamily:F.s,fontSize:14,marginBottom:32}}>{mode==="signup"?"Create your account":"Welcome back!"}</Text>
    <View style={{width:"100%"}}>
      <DI value={email} onChangeText={setEmail} placeholder="Email address" style={{marginBottom:10}}/>
      <DI value={pw} onChangeText={setPw} placeholder="Password" style={{marginBottom:6}}/>
      {err?<Text style={{color:C.r,fontSize:11,fontFamily:F.b,marginBottom:10,textAlign:"center"}}>{err}</Text>:<View style={{height:16}}/>}
      <Btn onPress={go} disabled={loading} style={{paddingVertical:14,backgroundColor:C.dp,marginBottom:16}}>
        {loading?<ActivityIndicator color="#fff" size="small"/>:<Text style={{fontFamily:F.xb,fontSize:13,color:"#fff"}}>{mode==="signup"?"Create Account":"Sign In"}</Text>}
      </Btn>
      <TouchableOpacity onPress={()=>{setMode(mode==="signup"?"signin":"signup");setErr("");}}><Text style={{color:C.p,fontFamily:F.b,fontSize:13,textAlign:"center"}}>{mode==="signup"?"Already have an account? Sign In":"Don't have an account? Sign Up"}</Text></TouchableOpacity>
      {mode==="signin"&&<TouchableOpacity onPress={async()=>{if(!email.trim()){setErr("Enter your email first.");return;}try{await sendPasswordResetEmail(auth,email.trim());Alert.alert("Reset Email Sent","Check your inbox for a password reset link.");}catch(e){setErr(e.code==="auth/user-not-found"?"No account found with that email.":"Couldn't send reset email. Try again.");}}} style={{marginTop:12}}><Text style={{color:C.tm,fontFamily:F.s,fontSize:12,textAlign:"center"}}>Forgot Password?</Text></TouchableOpacity>}
    </View>
  </ScrollView></KeyboardAvoidingView>;}

// ── Family Setup Screen ──
function FamilySetup({user,onComplete}){const[mode,setMode]=useState(null);const[role,setRole]=useState("parent");const[code,setCode]=useState("");const[err,setErr]=useState("");const[loading,setLoading]=useState(false);const[famName,setFamName]=useState("");const[childPick,setChildPick]=useState(null);const[childList,setChildList]=useState([]);const[joinedFamId,setJoinedFamId]=useState(null);const ins=useSafeAreaInsets();
  const createFamily=async()=>{if(!famName.trim()){setErr("Enter a family name.");return;}setLoading(true);setErr("");
    try{const fc=genFamilyCode();const famRef=doc(collection(db,"families"));
      await setDoc(famRef,{name:famName.trim(),code:fc,createdBy:user.uid,createdAt:new Date().toISOString()});
      await setDoc(doc(db,"families",famRef.id,"members",user.uid),{email:user.email,role,joinedAt:new Date().toISOString()});
      await setDoc(doc(db,"users",user.uid),{familyId:famRef.id,role});
      onComplete(famRef.id,role,fc);
    }catch(e){setErr(e.message);}setLoading(false);};
  const joinFamily=async()=>{if(!code.trim()){setErr("Enter a family code.");return;}setLoading(true);setErr("");
    try{const q2=query(collection(db,"families"),where("code","==",code.trim().toUpperCase()));const snap=await getDocs(q2);
      if(snap.empty){setErr("Family not found. Check the code.");setLoading(false);return;}
      const famDoc=snap.docs[0];const famId=famDoc.id;
      await setDoc(doc(db,"families",famId,"members",user.uid),{email:user.email,role,joinedAt:new Date().toISOString()});
      await setDoc(doc(db,"users",user.uid),{familyId:famId,role});
      onComplete(famId,role,famDoc.data().code);
    }catch(e){setErr(e.message);}setLoading(false);};
  const joinAsChild=async()=>{if(!code.trim()){setErr("Enter a family code.");return;}setLoading(true);setErr("");
    try{const q2=query(collection(db,"families"),where("code","==",code.trim().toUpperCase()));const snap=await getDocs(q2);
      if(snap.empty){setErr("Family not found. Check the code.");setLoading(false);return;}
      const famDoc=snap.docs[0];const famId=famDoc.id;
      const cSnap=await getDocs(collection(db,"families",famId,"children"));
      const kids=cSnap.docs.map(d=>({id:d.id,...d.data()}));
      if(kids.length===0){setErr("No children set up yet. Ask your parent to add you first.");setLoading(false);return;}
      setChildList(kids);setJoinedFamId(famId);setMode("pickChild");
    }catch(e){setErr(e.message);}setLoading(false);};
  const confirmChild=async()=>{if(!childPick||!joinedFamId)return;setLoading(true);
    try{
      await setDoc(doc(db,"families",joinedFamId,"members",user.uid),{email:user.email,role:"child",childId:childPick.id,joinedAt:new Date().toISOString()});
      await setDoc(doc(db,"users",user.uid),{familyId:joinedFamId,role:"child",childId:childPick.id});
      onComplete(joinedFamId,"child","");
    }catch(e){setErr(e.message);}setLoading(false);};

  if(!mode)return<View style={{flex:1,backgroundColor:C.bg,alignItems:"center",justifyContent:"center",paddingHorizontal:32}}>
    <Text style={{fontSize:56,marginBottom:12}}>👨‍👩‍👧‍👦</Text><Text style={{fontFamily:F.d,fontSize:24,color:C.p,marginBottom:4}}>Family Setup</Text>
    <Text style={{color:C.ts,fontFamily:F.s,fontSize:13,marginBottom:32,textAlign:"center"}}>Create a new family or join an existing one with a code.</Text>
    <Btn onPress={()=>setMode("create")} style={{width:"100%",paddingVertical:16,backgroundColor:C.dp,marginBottom:12}}>🏠 Create Family</Btn>
    <Btn onPress={()=>setMode("join")} style={{width:"100%",paddingVertical:16,backgroundColor:"rgba(255,255,255,0.06)",borderWidth:1.5,borderColor:C.cb,marginBottom:12}} ts={{color:C.t}}>🔗 Join as Parent / Guardian</Btn>
    <Btn onPress={()=>setMode("child")} style={{width:"100%",paddingVertical:16,backgroundColor:"rgba(59,130,246,0.1)",borderWidth:1.5,borderColor:"rgba(59,130,246,0.2)"}} ts={{color:C.p}}>👦 Join as Child</Btn>
    <TouchableOpacity onPress={()=>signOut(auth)} style={{marginTop:24}}><Text style={{color:C.tm,fontSize:12,fontFamily:F.b}}>Sign Out</Text></TouchableOpacity>
  </View>;

  // Child picking which profile they are
  if(mode==="pickChild")return<View style={{flex:1,backgroundColor:C.bg,alignItems:"center",justifyContent:"center",paddingHorizontal:32}}>
    <TouchableOpacity onPress={()=>{setMode("child");setChildPick(null);setErr("");}} style={{alignSelf:"flex-start",marginBottom:16}}><Text style={{color:C.p,fontFamily:F.b,fontSize:13}}>← Back</Text></TouchableOpacity>
    <Text style={{fontSize:44,marginBottom:12}}>👋</Text>
    <Text style={{fontFamily:F.d,fontSize:22,color:C.p,marginBottom:4}}>Which one are you?</Text>
    <Text style={{color:C.ts,fontFamily:F.s,fontSize:13,marginBottom:24,textAlign:"center"}}>Pick your name to connect this device to your profile.</Text>
    {childList.map(k=><TouchableOpacity key={k.id} onPress={()=>setChildPick(k)} style={{width:"100%",flexDirection:"row",alignItems:"center",gap:12,padding:16,borderRadius:16,marginBottom:10,backgroundColor:childPick?.id===k.id?"rgba(59,130,246,0.15)":C.cd,borderWidth:2,borderColor:childPick?.id===k.id?"rgba(59,130,246,0.4)":C.cb}}>
      <Text style={{fontSize:32}}>{k.emoji||"🧒"}</Text><Text style={{fontFamily:F.xb,fontSize:16,color:C.t}}>{k.name}</Text>
    </TouchableOpacity>)}
    {err?<Text style={{color:C.r,fontSize:11,fontFamily:F.b,marginBottom:10,textAlign:"center"}}>{err}</Text>:null}
    <Btn onPress={confirmChild} disabled={!childPick||loading} style={{width:"100%",paddingVertical:14,backgroundColor:childPick?C.dp:"rgba(255,255,255,0.06)",marginTop:8}}>
      {loading?<ActivityIndicator color="#fff" size="small"/>:<Text style={{fontFamily:F.xb,fontSize:13,color:childPick?"#fff":C.td}}>That's Me!</Text>}
    </Btn>
  </View>;

  return<KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1,backgroundColor:C.bg}}><ScrollView contentContainerStyle={{flexGrow:1,alignItems:"center",justifyContent:"center",paddingTop:ins.top+20,paddingBottom:40,paddingHorizontal:32}} keyboardShouldPersistTaps="handled">
    <TouchableOpacity onPress={()=>{setMode(null);setErr("");}} style={{alignSelf:"flex-start",marginBottom:16}}><Text style={{color:C.p,fontFamily:F.b,fontSize:13}}>← Back</Text></TouchableOpacity>
    <Text style={{fontSize:44,marginBottom:12}}>{mode==="create"?"🏠":mode==="child"?"👦":"🔗"}</Text>
    <Text style={{fontFamily:F.d,fontSize:22,color:C.p,marginBottom:4}}>{mode==="create"?"Create Family":mode==="child"?"Join as Child":"Join Family"}</Text>
    <Text style={{color:C.ts,fontFamily:F.s,fontSize:13,marginBottom:24,textAlign:"center"}}>{mode==="create"?"Set up your family and invite others with a code.":mode==="child"?"Enter the code your parent gave you.":"Enter the code from a family member."}</Text>
    {mode!=="child"&&<><Text style={{fontSize:12,color:C.tm,fontFamily:F.xb,textTransform:"uppercase",letterSpacing:2,marginBottom:10}}>My role</Text>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8,marginBottom:20,width:"100%"}}>{ROLES.map(r=><TouchableOpacity key={r.id} onPress={()=>setRole(r.id)} style={{width:(W-80)/2,paddingVertical:12,borderRadius:14,alignItems:"center",backgroundColor:role===r.id?"rgba(59,130,246,0.15)":C.cd,borderWidth:2,borderColor:role===r.id?"rgba(59,130,246,0.4)":C.cb}}><Text style={{fontSize:22,marginBottom:2}}>{r.emoji}</Text><Text style={{fontFamily:F.xb,fontSize:12,color:C.t}}>{r.name}</Text></TouchableOpacity>)}</View></>}
    <View style={{width:"100%"}}>
      {mode==="create"&&<DI value={famName} onChangeText={setFamName} placeholder="Family name (e.g. Smith Family)" style={{marginBottom:12}}/>}
      {(mode==="join"||mode==="child")&&<DI value={code} onChangeText={setCode} placeholder="Family code (e.g. BEAR-A1B2)" style={{marginBottom:12,textTransform:"uppercase"}}/>}
      {err?<Text style={{color:C.r,fontSize:11,fontFamily:F.b,marginBottom:10,textAlign:"center"}}>{err}</Text>:null}
      <Btn onPress={mode==="create"?createFamily:mode==="child"?joinAsChild:joinFamily} disabled={loading} style={{paddingVertical:14,backgroundColor:C.dp}}>
        {loading?<ActivityIndicator color="#fff" size="small"/>:<Text style={{fontFamily:F.xb,fontSize:13,color:"#fff"}}>{mode==="create"?"Create & Get Code":mode==="child"?"Find My Family":"Join Family"}</Text>}
      </Btn>
    </View>
  </ScrollView></KeyboardAvoidingView>;}

function PinGate({onSuccess}){const[pin,setPin]=useState("");const[err,setErr]=useState(false);const p=d=>{if(pin.length>=4)return;hap.tap();const n=pin+d;setPin(n);setErr(false);if(n.length===4){if(n===_storedPin)setTimeout(()=>{hap.success();onSuccess();},200);else setTimeout(()=>{hap.error();setErr(true);setPin("");},300);}};
  return<View style={{flex:1,backgroundColor:C.pb,alignItems:"center",justifyContent:"center",paddingBottom:80}}><Text style={{fontSize:44,marginBottom:14}}>🔐</Text><Text style={{fontFamily:F.d,fontSize:20,color:C.bl,marginBottom:6}}>Handler Access</Text><Text style={{fontSize:12,color:C.tm,fontFamily:F.s,marginBottom:20}}>Enter PIN</Text><View style={{flexDirection:"row",gap:12,marginBottom:24}}>{[0,1,2,3].map(i=><View key={i} style={{width:16,height:16,borderRadius:8,backgroundColor:i<pin.length?C.bl:"rgba(255,255,255,0.1)",borderWidth:2,borderColor:err?C.r:"rgba(255,255,255,0.1)"}}/>)}</View>{err&&<Text style={{color:C.r,fontSize:11,fontFamily:F.b,marginBottom:10}}>Wrong PIN</Text>}<View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"center",width:240,gap:12}}>{[1,2,3,4,5,6,7,8,9,null,0,"del"].map((d,i)=>d!==null&&d!=="del"?<TouchableOpacity key={i} delayPressIn={0} activeOpacity={0.5} hitSlop={{top:4,bottom:4,left:4,right:4}} onPress={()=>p(String(d))} style={{width:62,height:62,borderRadius:14,backgroundColor:"rgba(255,255,255,0.06)",borderWidth:1.5,borderColor:"rgba(255,255,255,0.08)",alignItems:"center",justifyContent:"center"}}><Text style={{color:C.t,fontFamily:F.xb,fontSize:20}}>{d}</Text></TouchableOpacity>:d==="del"?<TouchableOpacity key={i} delayPressIn={0} activeOpacity={0.5} hitSlop={{top:4,bottom:4,left:4,right:4}} onPress={()=>setPin(q=>q.slice(0,-1))} style={{width:62,height:62,borderRadius:14,backgroundColor:"rgba(255,255,255,0.04)",borderWidth:1.5,borderColor:"rgba(255,255,255,0.06)",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#888",fontFamily:F.xb,fontSize:13}}>⌫</Text></TouchableOpacity>:<View key={i} style={{width:62,height:62}}/>)}</View></View>;}

export default function App(){
  const[fl]=useFonts({Nunito_400Regular,Nunito_600SemiBold,Nunito_700Bold,Nunito_800ExtraBold,Nunito_900Black,LilitaOne_400Regular});
  // ── Auth State ──
  const[user,setUser]=useState(null);const[authLoading,setAuthLoading]=useState(true);
  const[familyId,setFamilyId]=useState(null);const[familyCode,setFamilyCode]=useState("");
  const[isChildDevice,setIsChildDevice]=useState(false);const[childDeviceId,setChildDeviceId]=useState(null);
  // ── App State (same as before) ──
  const[setup,setSetup]=useState(false);const[role,setRole]=useState("parent");const[view,setView]=useState("kid");
  const[kids,setKids]=useState([]);const[ac,setAc]=useState(null);const[tasks,setTasks]=useState([]);const[goals,setGoals]=useState([]);
  const[ulk,setUlk]=useState({});const[emojis,setEmojis]=useState({shield:"🛡️",chore:"🧹",homework:"📚",lock:"🔒",celebration:"🎉"});const[customApps,setCustomApps]=useState([]);
  const[streaks,setStreaks]=useState({});const[stars,setStars]=useState({});const[rewards,setRewards]=useState([]);
  const[lastDay,setLastDay]=useState(null);
  const[celebQueue,setCelebQueue]=useState([]);
  const addCeleb=(c)=>{setCelebQueue(p=>[...p,c]);};
  useEffect(()=>{
    _celebListener=(q)=>setCelebQueue([...q]);
    return()=>{_celebListener=null;};
  },[]);
  const celeb=(view==="kid"||isChildDevice)?celebQueue.find(c=>!c.childId||c.childId===ac):null;
  const dismissCeleb=()=>{if(celeb){setCelebQueue(p=>p.filter(c=>c!==celeb));_celebQueue=_celebQueue.filter(c=>c!==celeb);}};

  // ── In-app toast notifications ──
  const[toasts,setToasts]=useState([]);
  useEffect(()=>{
    _toastListener=(q)=>{setToasts([...q]);q.forEach(t=>{setTimeout(()=>{_toastQueue=_toastQueue.filter(x=>x.id!==t.id);setToasts(p=>p.filter(x=>x.id!==t.id));},3500);});};
    return()=>{_toastListener=null;};
  },[]);

  // ── Listen for auth changes ──
  useEffect(()=>{const unsub=onAuthStateChanged(auth,async(u)=>{
    setUser(u);
    if(u){
      try{const uDoc=await getDoc(doc(db,"users",u.uid));
        if(uDoc.exists()){const d=uDoc.data();setFamilyId(d.familyId);setRole(d.role||"parent");
          if(d.role==="child"&&d.childId){setIsChildDevice(true);setChildDeviceId(d.childId);_childDeviceIdRef=d.childId;setAc(d.childId);setView("kid");}
          else{setIsChildDevice(false);setChildDeviceId(null);}
        }
      }catch(e){console.log("user doc error:",e);}
    }else{setFamilyId(null);setSetup(false);setIsChildDevice(false);setChildDeviceId(null);}
    setAuthLoading(false);
  });return()=>unsub();},[]);

  // ── Register for push notifications ──
  useEffect(()=>{if(user){requestNotifPermission();Notifications.setBadgeCountAsync(0);if(familyId)getPushToken(user.uid,familyId);
    const badgeSub=AppState.addEventListener("change",(s)=>{if(s==="active")Notifications.setBadgeCountAsync(0);});
    return()=>badgeSub.remove();
  }},[user,familyId]);

  // ── Child device: request Screen Time authorization on setup ──
  useEffect(()=>{
    if(!isChildDevice||!setup)return;
    SL.requestAuth().then(r=>{if(r==="authorized")console.log("Screen Time authorized");});
  },[isChildDevice,setup]);

  // ── Child device: watch for unlock/lock from Firebase sync ──
  const prevUlkChild=useRef({});
  useEffect(()=>{
    if(!isChildDevice||!childDeviceId||!setup)return;
    const wasLocked=!prevUlkChild.current[childDeviceId];
    const isNowUnlocked=!!ulk[childDeviceId];
    if(isNowUnlocked&&wasLocked&&!_celebSeen){
      sendLocalNotif("🎉 Apps Unlocked!","Your apps are now unlocked! Great job! 🎮");
      _celebSeen=true;
    }
    if(!isNowUnlocked){_celebSeen=false;}
    prevUlkChild.current={...ulk};
  },[ulk]);

  // ── Child device: sync bedtime to native scheduler ──
  useEffect(()=>{
    if(!isChildDevice||!childDeviceId||!setup)return;
    const kid=kids.find(k=>k.id===childDeviceId);
    if(kid?.bedtime){
      const[h,m]=kid.bedtime.split(":").map(Number);
      SL.setBedtime(h,m);
    }else{
      SL.cancelBedtime();
    }
  },[kids,isChildDevice,childDeviceId]);

  // ── Child device: always shield on first load (safe default — settings listener will unshield if valid) ──
  useEffect(()=>{
    if(!isChildDevice||!childDeviceId||!setup||!ScreenLock)return;
    // Always shield on startup — the settings listener will unshield if ulk is from today
    const kid=kids.find(k=>k.id===childDeviceId);
    ScreenLock.shieldApps(kid?.name||"Champ").catch(()=>{});
    _celebSeen=false;
  },[setup,isChildDevice]);

  // ── Child device: re-sync shield state when app returns to foreground ──
  useEffect(()=>{
    if(!isChildDevice||!childDeviceId||!familyId||!setup)return;
    const handleAppState=(nextState)=>{
      if(nextState==="active"){
        Notifications.setBadgeCountAsync(0);
        getDoc(doc(db,"families",familyId,"settings","app")).then(d=>{
          if(d.exists()){
            const s=d.data();
            if(s.ulk){
              setUlk(s.ulk);
              const isToday=s.lastDay===new Date().toDateString();
              if(ScreenLock&&_childDeviceIdRef){
                if(s.ulk[_childDeviceIdRef]&&isToday){
                  _shieldLocked=true;
                  ScreenLock.unshieldApps().catch(()=>{});
                  setTimeout(()=>{_shieldLocked=false;},3000);
                  if(!_celebSeen){
                    sendLocalNotif("🎉 Apps Unlocked!","Your apps are now unlocked! Great job! 🎮");
                    _celebSeen=true;
                  }
                }else if(!_shieldLocked){
                  ScreenLock.shieldApps("Champ").catch(()=>{});
                  _celebSeen=false;
                }
              }
            }
          }
        });
      }
    };
    const sub=AppState.addEventListener("change",handleAppState);
    return()=>sub.remove();
  },[isChildDevice,childDeviceId,familyId,setup]);

  // ── Load family data from Firestore when familyId is set ──
  useEffect(()=>{
    if(!familyId)return;
    _familyIdRef=familyId;
    const unsubs=[];
    // Load family info
    getDoc(doc(db,"families",familyId)).then(d=>{if(d.exists())setFamilyCode(d.data().code||"");});
    // Listen to children
    unsubs.push(onSnapshot(collection(db,"families",familyId,"children"),snap=>{
      const k=snap.docs.map(d=>({id:d.id,...d.data()}));
      setKids(sortK(k));
      if(k.length>0&&!ac&&!childDeviceId)setAc(k[0].id);
      if(childDeviceId)setAc(childDeviceId);
      // Fix stale childDeviceId — if stored ID doesn't match any child, prompt re-pick
      if(_childDeviceIdRef&&k.length>0&&!k.find(c=>c.id===_childDeviceIdRef)&&!_mismatchShown){
        _mismatchShown=true;
        Alert.alert(
          "Profile Mismatch",
          "We need to reconnect your profile. Which child are you?",
          k.map(c=>({text:`${c.emoji||"🧒"} ${c.name}`,onPress:async()=>{
            _childDeviceIdRef=c.id;setChildDeviceId(c.id);setAc(c.id);
            if(auth.currentUser){
              await setDoc(doc(db,"users",auth.currentUser.uid),{childId:c.id},{merge:true});
              await setDoc(doc(db,"families",familyId,"members",auth.currentUser.uid),{childId:c.id},{merge:true});
            }
          }}))
        );
      }
      if(k.length>0)setSetup(true);
    }));
    // Listen to tasks
    unsubs.push(onSnapshot(collection(db,"families",familyId,"tasks"),snap=>{
      setTasks(snap.docs.map(d=>({id:d.id,...d.data()})));
    }));
    // Listen to goals
    unsubs.push(onSnapshot(collection(db,"families",familyId,"goals"),snap=>{
      setGoals(snap.docs.map(d=>({id:d.id,...d.data()})));
    }));
    // Listen to rewards
    unsubs.push(onSnapshot(collection(db,"families",familyId,"rewards"),snap=>{
      setRewards(snap.docs.map(d=>({id:d.id,...d.data()})));
    }));
    // Listen to customApps
    unsubs.push(onSnapshot(collection(db,"families",familyId,"customApps"),snap=>{
      setCustomApps(snap.docs.map(d=>({id:d.id,...d.data(),cat:"Custom"})));
    }));
    // ── Listen to cloud notifications (in-app toasts for parent, push handled by Cloud Function for child) ──
    let firstLoad=true;
    unsubs.push(onSnapshot(collection(db,"families",familyId,"notifications"),snap=>{
      if(firstLoad){firstLoad=false;return;}
      const amChild=!!_childDeviceIdRef;
      snap.docChanges().forEach(change=>{
        if(change.type==="added"){
          const n=change.doc.data();
          const isForMe=(amChild&&n.forRole==="child"&&(!n.childId||n.childId===_childDeviceIdRef))||(!amChild&&n.forRole==="handler");
          if(isForMe){
            if(!amChild){
              _toastQueue.push({id:Date.now()+Math.random(),title:n.title,body:n.body});
              if(_toastListener)_toastListener([..._toastQueue]);
            }
          }
        }
      });
    }));
    // Listen to family settings in real-time (emojis, streaks, stars, ulk)
    unsubs.push(onSnapshot(doc(db,"families",familyId,"settings","app"),d=>{
      if(d.exists()){const s=d.data();
        _skipSave=true;
        if(s.emojis)setEmojis(s.emojis);if(s.streaks)setStreaks(s.streaks);
        if(s.pin)_storedPin=s.pin;
        if(s.stars)setStars(s.stars);
        if(s.ulk)setUlk(s.ulk);
        if(s.lastDay)setLastDay(s.lastDay);
        // Direct native shield sync — only unshield if ulk data is from today
        if(ScreenLock&&_childDeviceIdRef&&s.ulk){
          const isToday=s.lastDay===new Date().toDateString();
          if(s.ulk[_childDeviceIdRef]&&isToday){
            _shieldLocked=true;
            ScreenLock.unshieldApps().catch(()=>{});
            setTimeout(()=>{_shieldLocked=false;},3000);
            if(!_celebSeen){
              sendLocalNotif("🎉 Apps Unlocked!","Your apps are now unlocked! Great job! 🎮");
              _celebSeen=true;
            }
          }else if(!_shieldLocked){
            ScreenLock.shieldApps("Champ").catch(()=>{});
            _celebSeen=false;
          }
        }
        setTimeout(()=>{_skipSave=false;},1500);
      }
    }));
    return()=>{unsubs.forEach(u=>u());_familyIdRef=null;};
  },[familyId,isChildDevice,childDeviceId]);

  // ── Save settings to Firestore when they change ──
  useEffect(()=>{if(!familyId||!setup||!lastDay||_skipSave)return;
    const t=setTimeout(()=>{fsWrite(`families/${familyId}/settings/app`,{emojis,streaks,stars,ulk,lastDay});},800);
    return()=>clearTimeout(t);
  },[emojis,streaks,stars,ulk,lastDay]);

  // ── Wrapped setters that write to Firestore ──
  const setKidsFS=useCallback((updater)=>{
    setKids(prev=>{const next=typeof updater==="function"?updater(prev):updater;
      next.forEach(k=>{if(familyId)fsWrite(`families/${familyId}/children/${k.id}`,{...k});});
      return next;});
  },[familyId]);

  const setTasksFS=useCallback((updater)=>{
    setTasks(prev=>{const next=typeof updater==="function"?updater(prev):updater;
      const clean=next.filter(t=>!t.removed);
      if(familyId){
        clean.forEach(t=>{fsWrite(`families/${familyId}/tasks/${t.id}`,{...t});});
        // Delete tasks that were in prev but aren't in clean (approved tasks dropped by New Day, removed tasks, etc)
        const nextIds=clean.map(t=>t.id);
        prev.forEach(t=>{if(!nextIds.includes(t.id))fsDelete(`families/${familyId}/tasks/${t.id}`);});
      }return clean;});
  },[familyId]);

  const setGoalsFS=useCallback((updater)=>{
    setGoals(prev=>{const next=typeof updater==="function"?updater(prev):updater;
      if(familyId){
        next.forEach(g=>{fsWrite(`families/${familyId}/goals/${g.id}`,{...g});});
        const prevIds=prev.map(g=>g.id);const nextIds=next.map(g=>g.id);
        prevIds.filter(id=>!nextIds.includes(id)).forEach(id=>fsDelete(`families/${familyId}/goals/${id}`));
      }return next;});
  },[familyId]);

  const setRewardsFS=useCallback((updater)=>{
    setRewards(prev=>{const next=typeof updater==="function"?updater(prev):updater;
      if(familyId){
        next.forEach(r=>{fsWrite(`families/${familyId}/rewards/${r.id}`,{...r});});
        const prevIds=prev.map(r=>r.id);const nextIds=next.map(r=>r.id);
        prevIds.filter(id=>!nextIds.includes(id)).forEach(id=>fsDelete(`families/${familyId}/rewards/${id}`));
      }return next;});
  },[familyId]);

  const setCustomAppsFS=useCallback((updater)=>{
    setCustomApps(prev=>{const next=typeof updater==="function"?updater(prev):updater;
      if(familyId){
        next.forEach(a=>{const{cat,...rest}=a;fsWrite(`families/${familyId}/customApps/${a.id}`,rest);});
        const prevIds=prev.map(a=>a.id);const nextIds=next.map(a=>a.id);
        prevIds.filter(id=>!nextIds.includes(id)).forEach(id=>fsDelete(`families/${familyId}/customApps/${id}`));
      }return next;});
  },[familyId]);

  // ── Bedtime auto-lock ──
  // ── Bedtime auto-lock + New Day check ──
  useEffect(()=>{
    if(!setup||kids.length===0)return;
    const check=()=>{
      const now=new Date();const h=now.getHours();const m=now.getMinutes();const nowMin=h*60+m;
      kids.forEach(k=>{if(!k.bedtime)return;const[bh,bm]=k.bedtime.split(":").map(Number);const btMin=bh*60+bm;
        if(nowMin>=btMin&&ulk[k.id]){setUlk(p=>({...p,[k.id]:false}));hap.heavy();sendLocalNotif("🌙 Bedtime",`${k.name}'s apps are now locked. Goodnight!`);sendCloudNotif("🌙 Bedtime","Your apps are now locked. Goodnight! 😴","child",k.id,"shield");}
        if(nowMin===btMin-15&&ulk[k.id]){sendLocalNotif("🌙 Bedtime Soon",`${k.name}'s apps lock in 15 minutes!`);}
      });
      const today=now.toDateString();
      if(lastDay&&today!==lastDay&&!_newDayRunning){_newDayRunning=true;runNewDay();setLastDay(today);setTimeout(()=>{_newDayRunning=false;},5000);}
      if(!lastDay)setLastDay(today);
    };check();const iv=setInterval(check,30000);return()=>clearInterval(iv);
  },[setup,kids,ulk,lastDay]);

  // ── New Day ──
  const runNewDay=()=>{
    hap.heavy();sendLocalNotif("🌅 New Day","Apps locked. Fresh tasks ready. Let's go!");
    // Notify all kids that apps are locked
    kids.forEach(k=>{sendCloudNotif("🌅 New Day!","Good morning! Your apps are locked. Complete your tasks to unlock! 💪","child",k.id,"shield");});
    kids.forEach(k=>{
      const kt2=tasks.filter(t=>t.childId===k.id&&!t.removed);const allDone=kt2.length>0&&kt2.every(t=>t.approved);
      setStreaks(p=>{const prev=p[k.id]||{current:0,best:0};if(allDone){const nc=prev.current+1;return{...p,[k.id]:{current:nc,best:Math.max(prev.best,nc)}};}return{...p,[k.id]:{current:0,best:prev.best}};});
      if(kt2.length>0&&kt2.every(t=>t.approved))setStars(p=>({...p,[k.id]:(p[k.id]||0)+kt2.length}));
    });
    setUlk({});
    setTasksFS(prev=>{const next=[];const recurring=[];
      prev.forEach(t=>{if(t.removed)return;if(t.approved){if(t.recurring)recurring.push(t);}else next.push({...t,overdue:true});});
      const today=new Date();const dow=today.getDay();const isWeekday=dow>=1&&dow<=5;const isWeekend=dow===0||dow===6;
      recurring.forEach(t=>{const r=t.recurring;if((r==="daily")||(r==="weekdays"&&isWeekday)||(r==="weekends"&&isWeekend)||(DOW_MAP[r]!==undefined&&DOW_MAP[r]===dow))
        next.push({id:String(uid()),label:t.label,type:t.type,childId:t.childId,done:false,proofSubmitted:false,approved:false,proofText:"",proofPhoto:null,rejectionReason:null,removed:false,recurring:t.recurring,overdue:false});
      });return next;});
  };

  // ── Setup handler (first child) ──
  const onSetup=({role:r,child})=>{
    setRole(r);const cid=String(uid());const childWithId={...child,id:cid};
    setKids([childWithId]);setAc(cid);
    if(familyId){fsWrite(`families/${familyId}/children/${cid}`,childWithId);}
    const defaultTasks=[
      {id:String(uid()),label:"Clean your room",type:"chore",childId:cid,done:false,proofSubmitted:false,approved:false,proofText:"",proofPhoto:null,rejectionReason:null,removed:false,recurring:"daily",overdue:false},
      {id:String(uid()),label:"Take out the trash",type:"chore",childId:cid,done:false,proofSubmitted:false,approved:false,proofText:"",proofPhoto:null,rejectionReason:null,removed:false,recurring:null,overdue:false},
      {id:String(uid()),label:"Math worksheet",type:"homework",childId:cid,done:false,proofSubmitted:false,approved:false,proofText:"",proofPhoto:null,rejectionReason:null,removed:false,recurring:"weekdays",overdue:false},
      {id:String(uid()),label:"Read for 20 minutes",type:"homework",childId:cid,done:false,proofSubmitted:false,approved:false,proofText:"",proofPhoto:null,rejectionReason:null,removed:false,recurring:"daily",overdue:false},
    ];
    setTasks(defaultTasks);
    if(familyId){defaultTasks.forEach(t=>fsWrite(`families/${familyId}/tasks/${t.id}`,t));}
    setSetup(true);
  };

  // ── Family setup callback ──
  const onFamilyComplete=(fid,r,fc)=>{setFamilyId(fid);setRole(r);setFamilyCode(fc);
    if(r==="child"){setIsChildDevice(true);setView("kid");}
  };

  // ── Loading & Auth gates ──
  if(!fl||authLoading)return<View style={{flex:1,backgroundColor:C.bg,alignItems:"center",justifyContent:"center"}}><ActivityIndicator color={C.p} size="large"/><Text style={{color:C.ts,fontFamily:"System",fontSize:13,marginTop:12}}>Loading...</Text></View>;
  if(!user)return<SafeAreaProvider><StatusBar barStyle="light-content"/><AuthScreen/></SafeAreaProvider>;
  if(!familyId)return<SafeAreaProvider><StatusBar barStyle="light-content"/><FamilySetup user={user} onComplete={onFamilyComplete}/></SafeAreaProvider>;
  if(!setup&&!isChildDevice)return<SafeAreaProvider><StatusBar barStyle="light-content"/><SetupScreen onComplete={onSetup}/></SafeAreaProvider>;
  if(isChildDevice&&!setup)return<View style={{flex:1,backgroundColor:C.bg,alignItems:"center",justifyContent:"center"}}><ActivityIndicator color={C.p} size="large"/><Text style={{color:C.ts,fontFamily:"System",fontSize:13,marginTop:12}}>Waiting for parent to set up your profile...</Text></View>;

  const sk=sortK(kids);const ck=kids.find(k=>k.id===ac)||kids[0];const cu=ck?!!ulk[ck.id]:false;
  return<SafeAreaProvider><StatusBar barStyle="light-content"/><View style={{flex:1}}>
    {view==="kid"&&ck&&<KidView child={ck} tasks={tasks} setTasks={setTasksFS} goals={goals} iu={cu} emojis={emojis} customApps={customApps} streaks={streaks} stars={stars} setStars={setStars} rewards={rewards} setRewards={setRewardsFS} onCeleb={addCeleb} isChildDevice={isChildDevice} onParentAccess={()=>setView("pin")}/>}
    {view==="pin"&&<PinGate onSuccess={()=>setView("parent")}/>}
    {view==="parent"&&<PV kids={kids} setKids={setKidsFS} tasks={tasks} setTasks={setTasksFS} goals={goals} setGoals={setGoalsFS} ulk={ulk} setUlk={setUlk} emojis={emojis} setEmojis={setEmojis} role={role} onNewDay={runNewDay} customApps={customApps} setCustomApps={setCustomAppsFS} streaks={streaks} stars={stars} setStars={setStars} rewards={rewards} setRewards={setRewardsFS} familyCode={familyCode} onSignOut={()=>signOut(auth)} onCeleb={addCeleb} isChildDevice={isChildDevice} onBack={()=>setView("kid")}/>}
    <View style={{position:"absolute",bottom:0,left:0,right:0,flexDirection:"row",justifyContent:"space-around",backgroundColor:"rgba(10,10,30,0.95)",borderTopWidth:1,borderTopColor:"rgba(255,255,255,0.06)",paddingTop:10,paddingBottom:Platform.OS==="ios"?28:16}}>
      {!isChildDevice&&sk.length>1&&view==="kid"&&<View style={{position:"absolute",top:-36,left:0,right:0,flexDirection:"row",justifyContent:"center",gap:6}}>{sk.map(k=><TouchableOpacity key={k.id} onPress={()=>setAc(k.id)} style={{paddingHorizontal:10,paddingVertical:4,borderRadius:8,backgroundColor:ac===k.id?"rgba(59,130,246,0.2)":"rgba(10,10,30,0.9)",borderWidth:1.5,borderColor:ac===k.id?"rgba(59,130,246,0.3)":"rgba(255,255,255,0.1)"}}><Text style={{fontFamily:F.b,fontSize:11,color:C.t}}>{k.emoji} {k.name}</Text></TouchableOpacity>)}</View>}
      <TouchableOpacity onPress={()=>setView("kid")} style={{alignItems:"center",opacity:view==="kid"?1:0.4}}><Text style={{fontSize:20}}>{ck?.emoji||"👦"}</Text><Text style={{fontSize:9,fontFamily:F.xb,color:C.p}}>{isChildDevice?(ck?.name||"Me"):"Kid"}</Text></TouchableOpacity>
      {!isChildDevice&&<TouchableOpacity onPress={()=>view!=="pin"&&view!=="parent"?setView("pin"):null} style={{alignItems:"center",opacity:view==="parent"||view==="pin"?1:0.4}}><Text style={{fontSize:20}}>{getRole(role).emoji}</Text><Text style={{fontSize:9,fontFamily:F.xb,color:C.g}}>{getRole(role).name}</Text></TouchableOpacity>}
    </View>
    {celeb&&<Celebration visible={true} message={celeb.msg} subMessage={celeb.sub} onDone={dismissCeleb}/>}
    {toasts.length>0&&<View style={{position:"absolute",top:0,left:0,right:0,zIndex:8888}} pointerEvents="box-none">
      {toasts.map((t,i)=><View key={t.id} style={{marginTop:i===0?56:4,marginHorizontal:16,backgroundColor:"rgba(30,30,60,0.97)",borderRadius:16,padding:14,flexDirection:"row",alignItems:"center",gap:10,borderWidth:1.5,borderColor:"rgba(59,130,246,0.3)",shadowColor:"#000",shadowOffset:{width:0,height:4},shadowOpacity:0.4,shadowRadius:12}}>
        <Text style={{fontSize:22}}>🛡️</Text>
        <View style={{flex:1}}>
          <Text style={{fontFamily:F.xb,fontSize:13,color:"#fff"}}>{t.title}</Text>
          <Text style={{fontFamily:F.r,fontSize:12,color:"rgba(255,255,255,0.7)",marginTop:1}}>{t.body}</Text>
        </View>
      </View>)}
    </View>}
  </View></SafeAreaProvider>;}
